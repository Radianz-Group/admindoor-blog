/**
 * Lets a message be logged once per `next build`, although static generation
 * loads posts in several worker processes.
 *
 * The first process to claim a key creates a marker file in
 * `{cwd}/.next/cache/admindoor-blog`; the others find it and stay quiet.
 * Node's file system is reached through `process.getBuiltinModule` rather than
 * an import, so this module stays safe in client bundles. Where that isn't
 * available (a browser, Node before 20.16), or outside a build, keys are only
 * remembered in this process.
 */

type MinimalFs = {
  mkdirSync(dir: string, options: { recursive: true }): unknown;
  writeFileSync(file: string, data: string, options: { flag: "wx" }): void;
  readdirSync(dir: string): string[];
  unlinkSync(file: string): void;
};

const MARKER_PREFIX = "report.";
const claimed = new Set<string>();

function defaultDir(): string {
  return `${process.cwd()}/.next/cache/admindoor-blog`;
}

/** The current `next build`, shared by its workers; `undefined` outside a build. */
function getBuildScope(): string | undefined {
  if (typeof process === "undefined") return undefined;
  if (process.env.NEXT_PHASE !== "phase-production-build") return undefined;
  const startTime = process.env.NEXT_PRIVATE_START_TIME;
  return startTime && /^\d+$/.test(startTime) ? startTime : undefined;
}

function getFs(): MinimalFs | undefined {
  try {
    const getBuiltinModule = (
      globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } }
    ).process?.getBuiltinModule;
    return getBuiltinModule?.("node:fs") as MinimalFs | undefined;
  } catch {
    return undefined;
  }
}

/** A short, stable hash (cyrb53), so file names don't depend on message text. */
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * True the first time `key` is claimed in this build (across its worker
 * processes), or in this process outside a build. When the marker can't be
 * written for another reason, it returns true: a repeated message beats a
 * missing one.
 */
export function claimOncePerBuild(key: string, dir: string = defaultDir()): boolean {
  const id = hash(key);
  if (claimed.has(id)) return false;
  claimed.add(id);

  const scope = getBuildScope();
  const fs = scope ? getFs() : undefined;
  if (!scope || !fs) return true;

  const scopePrefix = `${MARKER_PREFIX}${scope}.`;
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${dir}/${scopePrefix}${id}`, "", { flag: "wx" });
  } catch (error) {
    return (error as { code?: string }).code !== "EEXIST";
  }

  // Markers from earlier builds (Vercel restores `.next/cache`) are stale.
  try {
    for (const name of fs.readdirSync(dir)) {
      if (name.startsWith(MARKER_PREFIX) && !name.startsWith(scopePrefix)) {
        fs.unlinkSync(`${dir}/${name}`);
      }
    }
  } catch {
    // Best effort.
  }
  return true;
}

/** Forgets keys claimed in this process. For tests. */
export function clearClaimedReports(): void {
  claimed.clear();
}
