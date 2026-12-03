import { afterEach, describe, expect, it, vi } from "vitest";

import sampleResponse from "../fixtures/admindoor/sample-response.json";
import { createAdmindoorSource } from "../../src/adapters/admindoor/create-source";
import type { BlogConfig } from "../../src/core/config-schema";
import { createBlogDataLayer } from "../../src/core/create-data-layer";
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
});

describe("createBlogDataLayer", () => {
  it("returns posts from the configured source", async () => {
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

  it("leaves out unroutable, reserved and duplicate slugs with a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const layer = createBlogDataLayer(
      configWith(
        countingSource([
          post("good-post"),
          post("good-post", "Duplicate"),
          post("search"),
          post("p"),
          post("a/b"),
          post(""),
          post("Mixed_Case"),
        ]),
      ),
    );

    expect((await layer.getAllPosts()).map((entry) => entry.slug)).toEqual([
      "good-post",
      "Mixed_Case",
    ]);
    const messages = warn.mock.calls.map(([message]) => String(message));
    expect(messages).toHaveLength(6);
    expect(messages.filter((message) => message.includes("Left out"))).toHaveLength(5);
    expect(messages.find((message) => message.includes("Mixed_Case"))).toContain(
      "Kept",
    );
  });

  it("uses the config locale for date formatting", () => {
    const layer = createBlogDataLayer({
      ...configWith(countingSource([])),
      locale: "en-US",
    });

    expect(layer.formatPostDate("2024-06-15T00:00:00.000Z")).toBe("June 15, 2024");
  });
});
