import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { claimOncePerBuild, clearClaimedReports } from "../../src/core/report-once";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "admindoor-blog-report-"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  clearClaimedReports();
  rmSync(dir, { recursive: true, force: true });
});

function inBuild(startTime: string) {
  vi.stubEnv("NEXT_PHASE", "phase-production-build");
  vi.stubEnv("NEXT_PRIVATE_START_TIME", startTime);
}

describe("claimOncePerBuild", () => {
  it("claims a key once per process outside a build, without touching disk", () => {
    expect(claimOncePerBuild("issues", dir)).toBe(true);
    expect(claimOncePerBuild("issues", dir)).toBe(false);
    expect(claimOncePerBuild("other issues", dir)).toBe(true);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("claims a key once across the workers of a build", () => {
    inBuild("1000");

    expect(claimOncePerBuild("issues", dir)).toBe(true);
    // Another worker of the same build: new process memory, same disk.
    clearClaimedReports();
    expect(claimOncePerBuild("issues", dir)).toBe(false);
    // Different issues are still reported.
    expect(claimOncePerBuild("other issues", dir)).toBe(true);
  });

  it("claims again in the next build and removes the earlier build's markers", () => {
    inBuild("1000");
    claimOncePerBuild("issues", dir);
    writeFileSync(path.join(dir, "unrelated.json"), "{}");

    vi.stubEnv("NEXT_PRIVATE_START_TIME", "2000");
    clearClaimedReports();

    expect(claimOncePerBuild("issues", dir)).toBe(true);
    expect(readdirSync(dir).sort()).toEqual([
      expect.stringMatching(/^report\.2000\./),
      "unrelated.json",
    ]);
  });

  it("still claims when the marker can't be written", () => {
    inBuild("1000");
    const blocker = path.join(dir, "file");
    writeFileSync(blocker, "");

    expect(claimOncePerBuild("issues", path.join(blocker, "nested"))).toBe(true);
  });
});
