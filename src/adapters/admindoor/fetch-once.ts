import { createHash } from "node:crypto";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { AdmindoorHttpError, getText } from "./http";

export interface AdmindoorFetchOptions {
  /**
   * Where build and dev caches are written. Default
   * `{cwd}/.next/cache/admindoor-blog`. If it can't be written, the adapter
   * fetches without a disk cache.
   */
  cacheDir?: string;
  /** How long `next dev` reuses a payload. Default 5 minutes. */
  devCacheMaxAgeMs?: number;
  /** How long a running server (`next start`) reuses a payload in memory. Default 5 minutes. */
  runtimeCacheMaxAgeMs?: number;
  /** Attempts per fetch, counting the first. 429, 5xx and network errors are retried. Default 8. */
  maxAttempts?: number;
  /** Timeout per attempt, in ms. Default 60 seconds. */
  timeoutMs?: number;
}

type Mode = "build" | "dev" | "runtime";

const DEFAULT_DEV_MAX_AGE_MS = 5 * 60_000;
const DEFAULT_RUNTIME_MAX_AGE_MS = 5 * 60_000;
const DEFAULT_MAX_ATTEMPTS = 8;
const DEFAULT_TIMEOUT_MS = 60_000;
/** Build cache age limit when the build can't be identified (see getBuildScope). */
const UNSCOPED_BUILD_MAX_AGE_MS = 30 * 60_000;
/** How long a worker waits for another worker's fetch, which may be backing off on 429s. */
const LOCK_WAIT_MS = 15 * 60_000;
const LOCK_POLL_MS = 200;
const MAX_BACKOFF_MS = 60_000;

const memo = new Map<string, { promise: Promise<unknown>; storedAt: number }>();

function getMode(): Mode {
  if (process.env.NEXT_PHASE === "phase-production-build") return "build";
  if (process.env.NODE_ENV === "development") return "dev";
  return "runtime";
}

/**
 * Identifies the current `next build`. Static generation runs in several
 * worker processes; they all inherit the build's start time, which differs
 * between builds. So workers share one payload, and a payload cached by an
 * earlier build (Vercel restores `.next/cache`) is never reused.
 */
function getBuildScope(): { scope: string; maxAgeMs?: number } {
  const startTime = process.env.NEXT_PRIVATE_START_TIME;
  if (startTime && /^\d+$/.test(startTime)) return { scope: `build-${startTime}` };
  return { scope: `parent-${process.ppid}`, maxAgeMs: UNSCOPED_BUILD_MAX_AGE_MS };
}

function log(message: string): void {
  console.info(`[admindoor-blog] ${message}`);
}

function parseJson(text: string, url: string): unknown {
  const trimmed = text.trim();
  if (!trimmed)
    throw new Error(`[admindoor-blog] Admindoor returned an empty body for ${url}`);
  try {
    return JSON.parse(trimmed);
  } catch {
    throw new Error(`[admindoor-blog] Admindoor returned invalid JSON for ${url}`);
  }
}

function backoffMs(error: unknown, attempt: number): number {
  const fromServer =
    error instanceof AdmindoorHttpError ? error.retryAfterMs : undefined;
  const exponential = 1_000 * 2 ** (attempt - 1);
  const jitter = Math.random() * 500;
  return Math.min(MAX_BACKOFF_MS, (fromServer ?? exponential) + jitter);
}

/**
 * Error codes of failures that may pass on their own: dropped or refused
 * connections, DNS hiccups, timeouts, and a compressed body cut short.
 */
const RETRYABLE_ERROR_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ECONNABORTED",
  "EPIPE",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
  "ENETDOWN",
  "EHOSTUNREACH",
  "EHOSTDOWN",
  "Z_BUF_ERROR",
]);

/**
 * Retries 429, 5xx and network errors. Anything else, such as an invalid URL,
 * an unsupported protocol or a redirect loop, fails at once: retrying it only
 * delays the error.
 */
function isRetryable(error: unknown): boolean {
  if (error instanceof AdmindoorHttpError) return error.retryable;
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code !== undefined && RETRYABLE_ERROR_CODES.has(code);
}

async function fetchWithRetry(
  url: string,
  options: AdmindoorFetchOptions,
): Promise<string> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  for (let attempt = 1; ; attempt++) {
    try {
      const text = await getText(url, timeoutMs);
      log(`Fetched ${url} (${Math.round(text.length / 1024)} KB)`);
      return text;
    } catch (error) {
      if (attempt >= maxAttempts || !isRetryable(error)) throw error;
      const wait = backoffMs(error, attempt);
      console.warn(
        `[admindoor-blog] ${(error as Error).message}; retry ${attempt}/${maxAttempts - 1} in ${Math.round(wait)}ms`,
      );
      await delay(wait);
    }
  }
}

async function readCached(
  filePath: string,
  maxAgeMs: number | undefined,
): Promise<string | undefined> {
  try {
    if (
      maxAgeMs !== undefined &&
      Date.now() - (await stat(filePath)).mtimeMs > maxAgeMs
    ) {
      return undefined;
    }
    const text = await readFile(filePath, "utf8");
    return text.trim() ? text : undefined;
  } catch {
    return undefined;
  }
}

async function tryLock(lockPath: string): Promise<boolean> {
  try {
    await writeFile(lockPath, String(process.pid), { flag: "wx" });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  }
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Removes a lock whose process has exited (a killed worker or dev server). */
async function removeDeadLock(lockPath: string): Promise<void> {
  try {
    const owner = (await readFile(lockPath, "utf8")).trim();
    // Empty: the owner created the file but hasn't written its pid yet.
    if (!owner || isPidAlive(Number(owner))) return;
    if ((await readFile(lockPath, "utf8")).trim() !== owner) return;
    await unlink(lockPath);
  } catch {
    // No lock, or another worker removed it first.
  }
}

/** Deletes payloads that earlier builds left for the same URL. */
async function removeOtherScopes(
  dir: string,
  prefix: string,
  keep: string,
): Promise<void> {
  try {
    for (const name of await readdir(dir)) {
      if (name.startsWith(prefix) && name !== keep && name.endsWith(".json")) {
        await unlink(path.join(dir, name)).catch(() => undefined);
      }
    }
  } catch {
    // Best effort.
  }
}

async function loadThroughDisk(
  url: string,
  mode: "build" | "dev",
  options: AdmindoorFetchOptions,
): Promise<string> {
  const dir =
    options.cacheDir ?? path.join(process.cwd(), ".next", "cache", "admindoor-blog");
  const { scope, maxAgeMs } =
    mode === "build"
      ? getBuildScope()
      : { scope: "dev", maxAgeMs: options.devCacheMaxAgeMs ?? DEFAULT_DEV_MAX_AGE_MS };
  const prefix = `${createHash("sha256").update(url).digest("hex").slice(0, 16)}.`;
  const dataName = `${prefix}${scope}.json`;
  const dataPath = path.join(dir, dataName);
  const lockPath = path.join(dir, `${prefix}${scope}.lock`);

  try {
    await mkdir(dir, { recursive: true });
  } catch {
    // Read-only or missing file system: fetch without sharing.
    return fetchWithRetry(url, options);
  }

  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    const cached = await readCached(dataPath, maxAgeMs);
    if (cached !== undefined) return cached;

    await removeDeadLock(lockPath);
    let locked: boolean;
    try {
      locked = await tryLock(lockPath);
    } catch {
      return fetchWithRetry(url, options);
    }
    if (locked) break;

    if (Date.now() >= deadline) {
      throw new Error(
        `[admindoor-blog] Timed out waiting for another process to fetch ${url}`,
      );
    }
    await delay(LOCK_POLL_MS);
  }

  try {
    const cached = await readCached(dataPath, maxAgeMs);
    if (cached !== undefined) return cached;

    const text = await fetchWithRetry(url, options);
    // Validate before sharing, so other workers never read a bad payload.
    parseJson(text, url);

    try {
      const tmpPath = `${dataPath}.${process.pid}.tmp`;
      await writeFile(tmpPath, text, "utf8");
      await rename(tmpPath, dataPath);
      if (mode === "build") await removeOtherScopes(dir, prefix, dataName);
    } catch {
      // Other workers will fetch for themselves.
    }
    return text;
  } finally {
    await unlink(lockPath).catch(() => undefined);
  }
}

/**
 * Fetches JSON from an Admindoor URL once per `next build`, shared by every
 * static-generation worker. `next dev` and running servers reuse the payload
 * for a few minutes. Failed fetches are never cached.
 */
export function fetchAdmindoorJsonOnce<T = unknown>(
  url: string,
  options: AdmindoorFetchOptions = {},
): Promise<T> {
  const mode = getMode();
  const maxAgeMs =
    mode === "build"
      ? Number.POSITIVE_INFINITY
      : mode === "dev"
        ? (options.devCacheMaxAgeMs ?? DEFAULT_DEV_MAX_AGE_MS)
        : (options.runtimeCacheMaxAgeMs ?? DEFAULT_RUNTIME_MAX_AGE_MS);
  const key = `${mode}:${url}`;
  const hit = memo.get(key);

  if (hit && Date.now() - hit.storedAt < maxAgeMs) {
    return hit.promise as Promise<T>;
  }

  const promise = (async () => {
    const text =
      mode === "runtime"
        ? await fetchWithRetry(url, options)
        : await loadThroughDisk(url, mode, options);
    return parseJson(text, url) as T;
  })();

  memo.set(key, { promise, storedAt: Date.now() });
  promise.catch(() => {
    if (memo.get(key)?.promise === promise) memo.delete(key);
  });

  return promise;
}

/** Clears the in-memory cache. For tests. */
export function clearAdmindoorFetchMemo(): void {
  memo.clear();
}
