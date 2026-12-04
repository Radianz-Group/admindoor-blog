import { afterEach, describe, expect, it, vi } from "vitest";

import sampleResponse from "../fixtures/admindoor/sample-response.json";
import { createAdmindoorSource } from "../../src/adapters/admindoor/create-source";
import type { BlogConfig } from "../../src/core/config-schema";
import { createBlogDataLayer } from "../../src/core/create-data-layer";
import { clearClaimedReports } from "../../src/core/report-once";
import type { BlogContentSource, BlogPost } from "../../src/core/types";

function post(slug: string, title = slug): BlogPost {
  return {
    slug,
    title,
    excerpt: "Excerpt",
    content: "<p>Content</p>",
    publishedAt: "2024-06-15T00:00:00.000Z",
  };
}

function countingSource(posts: BlogPost[] | (() => Promise<BlogPost[]>)) {
  const getPosts = vi.fn(async () => (typeof posts === "function" ? posts() : posts));
  return { getPosts } satisfies BlogContentSource;
}

function configWith(content: BlogContentSource): BlogConfig {
  return { site: { name: "Test Site", url: "https://example.com" }, content };
}

afterEach(() => {
  vi.restoreAllMocks();
  clearClaimedReports();
});

describe("createBlogDataLayer", () => {
  it("returns posts from the configured source", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const layer = createBlogDataLayer(
      configWith(createAdmindoorSource({ data: sampleResponse })),
    );

    expect((await layer.getAllPosts()).map((entry) => entry.slug)).toEqual([
      "second-post",
      "first-post",
    ]);
  });

  it("caches posts after the first load", async () => {
    const source = countingSource([post("a")]);
    const layer = createBlogDataLayer(configWith(source));

    await layer.getAllPosts();
    await layer.getAllPosts();

    expect(source.getPosts).toHaveBeenCalledTimes(1);
  });

  it("deduplicates concurrent loads", async () => {
    const source = countingSource([post("a")]);
    const layer = createBlogDataLayer(configWith(source));

    await Promise.all([layer.getAllPosts(), layer.getAllPosts(), layer.getAllPosts()]);

    expect(source.getPosts).toHaveBeenCalledTimes(1);
  });

  it("tries again after a failed load instead of keeping the failure", async () => {
    let calls = 0;
    const source = countingSource(async () => {
      calls++;
      if (calls === 1) throw new Error("network down");
      return [post("a")];
    });
    const layer = createBlogDataLayer(configWith(source));

    await expect(layer.getAllPosts()).rejects.toThrow("network down");
    expect((await layer.getAllPosts()).map((entry) => entry.slug)).toEqual(["a"]);
  });

  it("finds a post by slug, raw or percent-encoded", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const layer = createBlogDataLayer(
      configWith(
        countingSource([post("first-post", "First Post"), post("Ünïcode Post")]),
      ),
    );

    expect((await layer.getPostBySlug("first-post"))?.title).toBe("First Post");
    expect((await layer.getPostBySlug("%C3%9Cn%C3%AFcode%20Post"))?.slug).toBe(
      "Ünïcode Post",
    );
    expect(await layer.getPostBySlug("missing")).toBeUndefined();
    expect(await layer.getPostBySlug("%E0%A4%A")).toBeUndefined();
  });

  it("leaves out posts that fail validation, logs each one and keeps going", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const layer = createBlogDataLayer(
      configWith(
        countingSource([
          post("good-post"),
          post("good-post", "Duplicate"),
          post("search"),
          { ...post("bad-date", "Bad Date"), publishedAt: "18/02/2025" },
          { ...post("empty", "Empty"), content: "<p> </p>" },
          post("Mixed_Case"),
        ]),
      ),
    );

    expect((await layer.getAllPosts()).map((entry) => entry.slug)).toEqual([
      "good-post",
      "Mixed_Case",
    ]);
    expect(error.mock.calls.map(([message]) => message)).toEqual([
      '[admindoor-blog] Left out post "Duplicate" (slug "good-post"): an earlier post already uses this slug.',
      '[admindoor-blog] Left out post "search" (slug "search"): a blog route already uses this slug.',
      '[admindoor-blog] Left out post "Bad Date" (slug "bad-date"): its publish date "18/02/2025" isn\'t a valid date.',
      '[admindoor-blog] Left out post "Empty" (slug "empty"): its body is empty.',
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('Kept post "Mixed_Case"');
  });

  it("leaves out the fixture's invalid Admindoor post", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const layer = createBlogDataLayer(
      configWith(createAdmindoorSource({ data: sampleResponse })),
    );

    expect(await layer.getAllPosts()).toHaveLength(2);
    expect(error).toHaveBeenCalledWith(
      '[admindoor-blog] Left out post "Invalid Post" (slug ""): it has no slug; its body is empty; it has no publish date.',
    );
  });

  it("fails the build on invalid posts when validation.onInvalidPost is fail", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const layer = createBlogDataLayer({
      ...configWith(
        countingSource([post("good"), { ...post("bad", "Bad"), publishedAt: "never" }]),
      ),
      validation: { onInvalidPost: "fail" },
    });

    await expect(layer.getAllPosts()).rejects.toThrow(
      '[admindoor-blog] 1 post can\'t be published:\n  - post "Bad" (slug "bad"): its publish date "never" isn\'t a valid date.',
    );
    expect(error).toHaveBeenCalledWith(
      '[admindoor-blog] Can\'t publish post "Bad" (slug "bad"): its publish date "never" isn\'t a valid date.',
    );
  });

  it("doesn't fail on kept-with-warning posts when validation.onInvalidPost is fail", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const layer = createBlogDataLayer({
      ...configWith(countingSource([post("Mixed_Case")])),
      validation: { onInvalidPost: "fail" },
    });

    expect(await layer.getAllPosts()).toHaveLength(1);
  });

  it("logs the same issues once, however many data layers load them", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const posts = [post("good"), post("good", "Duplicate")];

    for (let i = 0; i < 3; i++) {
      await createBlogDataLayer(configWith(countingSource(posts))).getAllPosts();
    }

    expect(error).toHaveBeenCalledTimes(1);
  });

  it("uses the config locale for date formatting", () => {
    const layer = createBlogDataLayer({
      ...configWith(countingSource([])),
      locale: "en-US",
    });

    expect(layer.formatPostDate("2024-06-15T00:00:00.000Z")).toBe("June 15, 2024");
  });
});
