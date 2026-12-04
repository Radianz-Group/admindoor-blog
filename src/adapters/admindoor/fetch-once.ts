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
  /** Attempts per fetch, counting the first. 429, 5xx and network errors are retried. Default 8. */
  maxAttempts?: number;
  /** Timeout per attempt, in ms. Default 60 seconds. */
  timeoutMs?: number;
}

type Mode = "build" | "dev" | "runtime";

const DEFAULT_MAX_ATTEMPTS = 8;
const DEFAULT_TIMEOUT_MS = 60_000;
/** Cache age limit when the run can't be identified (see getRunScope). */
const UNSCOPED_MAX_AGE_MS = 30 * 60_000;
/**
 * How long a worker waits for the fetch lock while another worker fetches,
 * which may be backing off on 429s.
 */
const FETCH_LOCK_WAIT_MS = 15 * 60_000;
/** How often a waiting worker checks for the payload or a free fetch lock. */
const FETCH_LOCK_POLL_MS = 200;
/**
 * The recovery lock is held for a few file operations. One older than this
 * was left by a process that crashed while holding it.
 */
const RECOVERY_LOCK_STALE_MS = 10_000;
const MAX_BACKOFF_MS = 60_000;

/** Validated payload text per URL, for the life of the process. */
const memo = new Map<string, Promise<string>>();

function getMode(): Mode {
  if (process.env.NEXT_PHASE === "phase-production-build") return "build";
  if (process.env.NODE_ENV === "development") return "dev";
  return "runtime";
}

/**
 * Identifies the current `next build` or `next dev` run. The `next` CLI
 * records its start time, and every process it starts (static-generation
 * workers, the dev server) inherits it. So the processes of one run share one
 * payload, and a payload cached by an earlier run (Vercel restores
 * `.next/cache`) is never reused: each build and each `next dev` start
 * fetches fresh.
 */
function getRunScope(mode: "build" | "dev"): { scope: string; maxAgeMs?: number } {
  const startTime = process.env.NEXT_PRIVATE_START_TIME;
  if (startTime && /^\d+$/.test(startTime)) return { scope: `${mode}-${startTime}` };
  return { scope: `${mode}-parent-${process.ppid}`, maxAgeMs: UNSCOPED_MAX_AGE_MS };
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
 * connections, DNS hiccups, timeouts, and a body cut short.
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
  "ERR_STREAM_PREMATURE_CLOSE",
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

/*
 * Cross-process locks. Build workers are separate processes, so the locks are
 * files: a worker holds a lock while its file exists, and the file holds the
 * owner's pid.
 *
 * - Fetch lock (`{hash}.{scope}.fetch.lock`): a mutex. The worker that holds
 *   it fetches the payload; the others wait for the payload file.
 * - Recovery lock (`{hash}.{scope}.fetch.recovery.lock`): a mutex for clearing
 *   a fetch lock whose owner crashed, so only one worker does that at a time.
 */

/**
 * Takes a lock if it's free. Creating the file with `wx` fails when it
 * already exists, so only one process can succeed.
 */
async function tryAcquireLock(lockPath: string): Promise<boolean> {
  try {
    await writeFile(lockPath, String(process.pid), { flag: "wx" });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  }
}

async function releaseLock(lockPath: string): Promise<void> {
  await unlink(lockPath).catch(() => undefined);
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

/** True when the lock exists and its owner exited without releasing it. */
async function isLockAbandoned(lockPath: string): Promise<boolean> {
  try {
    const owner = (await readFile(lockPath, "utf8")).trim();
    // Empty: the owner created the file but hasn't written its pid yet.
    return owner !== "" && !isPidAlive(Number(owner));
  } catch {
    return false;
  }
}

function getRecoveryLockPath(lockPath: string): string {
  return lockPath.replace(/\.lock$/, ".recovery.lock");
}

/** Deletes a recovery lock left by a process that crashed while holding it. */
async function clearStaleRecoveryLock(recoveryLockPath: string): Promise<void> {
  try {
    if (Date.now() - (await stat(recoveryLockPath)).mtimeMs > RECOVERY_LOCK_STALE_MS) {
      await unlink(recoveryLockPath);
    }
  } catch {
    // Gone already.
  }
}

/**
 * Removes a lock whose owner exited without releasing it (a killed worker or
 * dev server), so a waiting worker can take it.
 *
 * Only the holder of the recovery lock may do this. Otherwise two workers
 * could both see the abandoned lock: the first removes it, a third worker
 * takes a new one, and the second then removes that live lock, so two workers
 * fetch. Holding the recovery lock, the worker checks the owner again before
 * removing anything. Exported for tests.
 */
export async function clearAbandonedLock(lockPath: string): Promise<void> {
  if (!(await isLockAbandoned(lockPath))) return;

  const recoveryLockPath = getRecoveryLockPath(lockPath);
  try {
    if (!(await tryAcquireLock(recoveryLockPath))) {
      // Another worker is clearing it; remove its recovery lock only if it crashed.
      await clearStaleRecoveryLock(recoveryLockPath);
      return;
    }
  } catch {
    return;
  }

  try {
    if (await isLockAbandoned(lockPath)) await unlink(lockPath);
  } catch {
    // Another worker removed it first.
  } finally {
    await releaseLock(recoveryLockPath);
  }
}

/** Deletes payloads that earlier runs of the same mode left for the same URL. */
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
  const { scope, maxAgeMs } = getRunScope(mode);
  const prefix = `${createHash("sha256").update(url).digest("hex").slice(0, 16)}.`;
  const dataName = `${prefix}${scope}.json`;
  const dataPath = path.join(dir, dataName);
  const fetchLockPath = path.join(dir, `${prefix}${scope}.fetch.lock`);

  try {
    await mkdir(dir, { recursive: true });
  } catch {
    // Read-only or missing file system: fetch without sharing.
    return fetchWithRetry(url, options);
  }

  const deadline = Date.now() + FETCH_LOCK_WAIT_MS;
  for (;;) {
    const cached = await readCached(dataPath, maxAgeMs);
    if (cached !== undefined) return cached;

    await clearAbandonedLock(fetchLockPath);
    let acquired: boolean;
    try {
      acquired = await tryAcquireLock(fetchLockPath);
    } catch {
      return fetchWithRetry(url, options);
    }
    if (acquired) break;

    if (Date.now() >= deadline) {
      throw new Error(
        `[admindoor-blog] Timed out waiting for another process to fetch ${url}`,
      );
    }
    await delay(FETCH_LOCK_POLL_MS);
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
      await removeOtherScopes(dir, `${prefix}${mode}-`, dataName);
    } catch {
      // Other workers will fetch for themselves.
    }
    return text;
  } finally {
    await releaseLock(fetchLockPath);
  }
}

/**
 * Fetches JSON from an Admindoor URL once per `next build`, shared by every
 * static-generation worker, and once per `next dev` start. A running server
 * (`next start`) fetches once and keeps the payload. To pick up new or edited
 * posts, build again (a redeploy) or restart `next dev`. Failed fetches are
 * never cached.
 *
 * Each call returns a new copy of the payload, so a caller that changes it
 * doesn't change what later callers get.
 */
export function fetchAdmindoorJsonOnce<T = unknown>(
  url: string,
  options: AdmindoorFetchOptions = {},
): Promise<T> {
  const mode = getMode();
  const key = `${mode}:${url}`;
  let text = memo.get(key);

  if (!text) {
    const promise = (async () => {
      const loaded =
        mode === "runtime"
          ? await fetchWithRetry(url, options)
          : await loadThroughDisk(url, mode, options);
      parseJson(loaded, url);
      return loaded;
    })();
    memo.set(key, promise);
    promise.catch(() => {
      if (memo.get(key) === promise) memo.delete(key);
    });
    text = promise;
  }

  return text.then((loaded) => parseJson(loaded, url) as T);
}

/** Clears the in-memory cache. For tests. */
export function clearAdmindoorFetchMemo(): void {
  memo.clear();
}
