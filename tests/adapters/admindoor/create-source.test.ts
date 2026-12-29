import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import sampleResponse from "../../fixtures/admindoor/sample-response.json";
import {
  createAdmindoorSource,
  fetchAdmindoorBlogContent,
  normalizeAdmindoorResponse,
} from "../../../src/adapters/admindoor/create-source";
import { getAdmindoorBlogApiUrl } from "../../../src/adapters/admindoor/endpoints";
import {
  clearAdmindoorFetchMemo,
  fetchAdmindoorJsonOnce,
  clearAbandonedLock,
} from "../../../src/adapters/admindoor/fetch-once";

type Reply = {
  status: number;
  body?: string;
  headers?: Record<string, string>;
  /** Drop the connection instead of answering. */
  reset?: boolean;
  /** Send this much of a gzip body, then stall or drop the connection. */
  partial?: { gzip: Buffer; then: "stall" | "reset" };
};

let server: http.Server;
let baseUrl: string;
let replies: Reply[] = [];
let requests: string[] = [];
let cacheDir: string;
const payload = JSON.stringify(sampleResponse);

beforeAll(async () => {
  server = http.createServer((request, response) => {
    requests.push(request.url ?? "");
    const reply = replies.shift() ?? { status: 200, body: payload };
    if (reply.reset) {
      request.socket.destroy();
      return;
    }
    if (reply.partial) {
      const { gzip, then } = reply.partial;
      response.writeHead(200, { "content-encoding": "gzip" });
      response.write(gzip.subarray(0, Math.floor(gzip.length / 2)), () => {
        if (then === "reset") request.socket.destroy();
      });
      return;
    }
    response.writeHead(reply.status, reply.headers);
    response.end(reply.body ?? "");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  replies = [];
  requests = [];
  cacheDir = mkdtempSync(path.join(tmpdir(), "admindoor-blog-test-"));
  clearAdmindoorFetchMemo();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(cacheDir, { recursive: true, force: true });
});

let urlCounter = 0;
/** A fresh URL per test, so the in-memory cache never carries over. */
function nextUrl(): string {
  return `${baseUrl}/api/v1/project-${++urlCounter}/content`;
}

describe("createAdmindoorSource with data", () => {
  it("normalizes a payload you pass, without fetching", async () => {
    const posts = await createAdmindoorSource({ data: sampleResponse }).getPosts();

    // The fixture's invalid post is passed on (last, having no date) for the
    // data layer's validation layer to leave out.
    expect(posts.map((post) => post.slug)).toEqual(["second-post", "first-post", ""]);
    expect(requests).toHaveLength(0);
  });

  it("accepts a function returning the payload", async () => {
    const source = createAdmindoorSource({ data: async () => sampleResponse });

    expect(await source.getPosts()).toHaveLength(3);
  });

  it("passes every post on without judging or logging it", () => {
    const error = vi.spyOn(console, "error");
    const warn = vi.spyOn(console, "warn");

    const posts = normalizeAdmindoorResponse({
      blogs: [
        {},
        { urlSlug: "bad-date", publishedAt: "18/02/2025", updatedAt: "later" },
      ],
    });

    expect(posts.map((post) => post.slug)).toEqual(["", "bad-date"]);
    expect(posts[1]).toMatchObject({ publishedAt: "18/02/2025", updatedAt: "later" });
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("rejects a payload without a blogs array", async () => {
    const source = createAdmindoorSource({ data: {} as never });

    await expect(source.getPosts()).rejects.toThrow(/no "blogs" array/);
  });

  it("explains a missing project ID", async () => {
    await expect(createAdmindoorSource({ projectId: "  " }).getPosts()).rejects.toThrow(
      /projectId, an apiUrl or data/,
    );
  });
});

describe("createAdmindoorSource fetching", () => {
  it("builds the blog API URL from a project ID", () => {
    expect(getAdmindoorBlogApiUrl("abc123")).toBe(
      "https://app.admindoor.com/api/v1/abc123/content/blog",
    );
  });

  it("fetches once for concurrent and repeated calls", async () => {
    const apiUrl = nextUrl();
    const a = createAdmindoorSource({ apiUrl });
    const b = createAdmindoorSource(apiUrl);

    const [first, second] = await Promise.all([a.getPosts(), b.getPosts()]);
    await a.getPosts();

    expect(first).toHaveLength(3);
    expect(second).toHaveLength(3);
    expect(requests).toHaveLength(1);
  });

  it("decodes gzip responses", async () => {
    replies = [
      {
        status: 200,
        body: gzipSync(payload) as unknown as string,
        headers: { "content-encoding": "gzip" },
      },
    ];

    expect(await createAdmindoorSource({ apiUrl: nextUrl() }).getPosts()).toHaveLength(
      3,
    );
  });

  it("retries a 429 and honours Retry-After", async () => {
    replies = [{ status: 429, headers: { "retry-after": "0" } }];

    expect(await createAdmindoorSource({ apiUrl: nextUrl() }).getPosts()).toHaveLength(
      3,
    );
    expect(requests).toHaveLength(2);
  });

  it("does not retry a 404", async () => {
    replies = [{ status: 404 }];

    await expect(
      createAdmindoorSource({ apiUrl: nextUrl() }).getPosts(),
    ).rejects.toThrow(/404/);
    expect(requests).toHaveLength(1);
  });

  it("retries a dropped connection", async () => {
    replies = [{ status: 0, reset: true }];

    expect(await createAdmindoorSource({ apiUrl: nextUrl() }).getPosts()).toHaveLength(
      3,
    );
    expect(requests).toHaveLength(2);
  });

  it("times out a compressed response that stalls partway", async () => {
    replies = [{ status: 200, partial: { gzip: gzipSync(payload), then: "stall" } }];

    await expect(
      fetchAdmindoorBlogContent({ apiUrl: nextUrl(), maxAttempts: 1, timeoutMs: 200 }),
    ).rejects.toThrow();
  });

  it("retries a compressed response dropped partway", async () => {
    replies = [{ status: 200, partial: { gzip: gzipSync(payload), then: "reset" } }];

    expect(await createAdmindoorSource({ apiUrl: nextUrl() }).getPosts()).toHaveLength(
      3,
    );
    expect(requests).toHaveLength(2);
  });

  it("gives each caller its own copy of the payload", async () => {
    const apiUrl = nextUrl();

    const first = await fetchAdmindoorBlogContent({ apiUrl });
    first.blogs![0]!.title += " | Site";
    const second = await fetchAdmindoorBlogContent({ apiUrl });

    expect(second.blogs![0]!.title).toBe(sampleResponse.blogs[0]!.title);
    expect(requests).toHaveLength(1);
  });

  it("does not retry a configuration mistake", async () => {
    await expect(
      fetchAdmindoorBlogContent({ apiUrl: "www.example.com/api/v1/x/content" }),
    ).rejects.toThrow(/Invalid URL/);
    await expect(
      fetchAdmindoorBlogContent({ apiUrl: "ftp://127.0.0.1/api/v1/x/content" }),
    ).rejects.toThrow(/not supported/);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("does not cache a failure", async () => {
    const apiUrl = nextUrl();
    replies = [{ status: 500 }];

    await expect(fetchAdmindoorBlogContent({ apiUrl, maxAttempts: 1 })).rejects.toThrow(
      /500/,
    );
    expect((await fetchAdmindoorBlogContent({ apiUrl })).blogs).toHaveLength(3);
    expect(requests).toHaveLength(2);
  });

  it("rejects invalid JSON", async () => {
    replies = [{ status: 200, body: "<html>maintenance</html>" }];

    await expect(
      createAdmindoorSource({ apiUrl: nextUrl() }).getPosts(),
    ).rejects.toThrow(/invalid JSON/);
  });
});

describe("fetchAdmindoorJsonOnce during next build", () => {
  it("shares one payload between workers of a build and refetches for the next build", async () => {
    const url = nextUrl();
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    vi.stubEnv("NEXT_PRIVATE_START_TIME", "1000");

    await fetchAdmindoorJsonOnce(url, { cacheDir });
    // Another worker of the same build: new process memory, same disk cache.
    clearAdmindoorFetchMemo();
    await fetchAdmindoorJsonOnce(url, { cacheDir });
    expect(requests).toHaveLength(1);

    // A later build that restored the cache directory.
    vi.stubEnv("NEXT_PRIVATE_START_TIME", "2000");
    clearAdmindoorFetchMemo();
    await fetchAdmindoorJsonOnce(url, { cacheDir });
    expect(requests).toHaveLength(2);

    // The earlier build's payload is cleaned up.
    expect(readdirSync(cacheDir).filter((name) => name.endsWith(".json"))).toEqual([
      expect.stringContaining("build-2000"),
    ]);
  });

  it("shares one payload during a next dev run and refetches when it restarts", async () => {
    const url = nextUrl();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PRIVATE_START_TIME", "1000");

    await fetchAdmindoorJsonOnce(url, { cacheDir });
    // The dev server reloaded the module: new memory, same disk cache.
    clearAdmindoorFetchMemo();
    await fetchAdmindoorJsonOnce(url, { cacheDir });
    expect(requests).toHaveLength(1);

    // `next dev` was restarted.
    vi.stubEnv("NEXT_PRIVATE_START_TIME", "2000");
    clearAdmindoorFetchMemo();
    await fetchAdmindoorJsonOnce(url, { cacheDir });
    expect(requests).toHaveLength(2);
    expect(readdirSync(cacheDir).filter((name) => name.endsWith(".json"))).toEqual([
      expect.stringContaining("dev-2000"),
    ]);
  });

  it("fetches without a disk cache when the directory can't be written", async () => {
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    const blocker = path.join(cacheDir, "file");
    await import("node:fs/promises").then((fs) => fs.writeFile(blocker, ""));

    const data = await fetchAdmindoorJsonOnce<{ blogs: unknown[] }>(nextUrl(), {
      cacheDir: path.join(blocker, "nested"),
    });

    expect(data.blogs).toHaveLength(3);
  });
});

/** The pid of a process that has already exited, like a crashed build worker. */
function exitedPid(): number {
  return spawnSync(process.execPath, ["-e", ""]).pid!;
}

describe("clearAbandonedLock", () => {
  let lockPath: string;
  let recoveryLockPath: string;

  beforeEach(() => {
    lockPath = path.join(cacheDir, "payload.fetch.lock");
    recoveryLockPath = path.join(cacheDir, "payload.fetch.recovery.lock");
  });

  it("removes a lock whose owner exited, and releases the recovery lock", async () => {
    writeFileSync(lockPath, String(exitedPid()));

    await clearAbandonedLock(lockPath);

    expect(existsSync(lockPath)).toBe(false);
    expect(existsSync(recoveryLockPath)).toBe(false);
  });

  it("keeps a lock whose owner is running", async () => {
    writeFileSync(lockPath, String(process.pid));

    await clearAbandonedLock(lockPath);

    expect(existsSync(lockPath)).toBe(true);
  });

  it("leaves the lock to the worker holding the recovery lock", async () => {
    // That worker may already have removed the abandoned lock, and this file
    // could be a live worker's new lock.
    writeFileSync(lockPath, String(exitedPid()));
    writeFileSync(recoveryLockPath, String(process.pid));

    await clearAbandonedLock(lockPath);

    expect(existsSync(lockPath)).toBe(true);
    expect(existsSync(recoveryLockPath)).toBe(true);
  });

  it("clears a recovery lock left by a crash, then removes the lock", async () => {
    writeFileSync(lockPath, String(exitedPid()));
    writeFileSync(recoveryLockPath, String(exitedPid()));
    const old = new Date(Date.now() - 60_000);
    utimesSync(recoveryLockPath, old, old);

    await clearAbandonedLock(lockPath);
    expect(existsSync(recoveryLockPath)).toBe(false);
    await clearAbandonedLock(lockPath);

    expect(existsSync(lockPath)).toBe(false);
  });

  it("lets a build fetch after a worker crashed holding the lock", async () => {
    const url = nextUrl();
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    vi.stubEnv("NEXT_PRIVATE_START_TIME", "3000");

    // Find the lock path this URL and build use, then leave a crashed worker's lock there.
    await fetchAdmindoorJsonOnce(url, { cacheDir });
    const dataFile = readdirSync(cacheDir).find((name) => name.endsWith(".json"))!;
    rmSync(path.join(cacheDir, dataFile));
    writeFileSync(
      path.join(cacheDir, dataFile.replace(/\.json$/, ".fetch.lock")),
      String(exitedPid()),
    );
    clearAdmindoorFetchMemo();

    await fetchAdmindoorJsonOnce(url, { cacheDir });

    expect(requests).toHaveLength(2);
  });
});
