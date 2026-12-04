import { describe, expect, it } from "vitest";

import { createBlogConfig } from "../../src/next/create-blog-config";
import { getBlogRedirects } from "../../src/next/redirects";

const baseInput = {
  site: { name: "Test Site", url: "https://www.example.com" },
  content: { getPosts: async () => [] },
};

describe("createBlogConfig", () => {
  it("parses input and applies defaults", () => {
    const config = createBlogConfig(baseInput);

    expect(config.locale).toBe("en-IN");
    expect(config.listing?.postsPerPage).toBe(12);
    expect(config.site.name).toBe("Test Site");
  });

  it("preserves explicit listing and locale overrides", () => {
    const config = createBlogConfig({
      ...baseInput,
      locale: "en-US",
      listing: {
        postsPerPage: 6,
        title: "News",
      },
    });

    expect(config.locale).toBe("en-US");
    expect(config.listing?.postsPerPage).toBe(6);
    expect(config.listing?.title).toBe("News");
  });
});

describe("getBlogRedirects", () => {
  // 1.x permanently redirected /blog → /blog/p/1 and browsers cache that
  // forever, so a /blog/p/1 → /blog rule would loop for returning visitors.
  it("does not redirect listing page 1 to the blog index", () => {
    expect(getBlogRedirects(createBlogConfig(baseInput))).toEqual([]);

    const config = createBlogConfig({
      ...baseInput,
      routes: { basePath: "/articles", listingPath: "/articles/page" },
      search: { enabled: true },
    });
    for (const rule of getBlogRedirects(config)) {
      expect(rule.source).not.toBe("/articles/page/1");
      expect(rule.destination).not.toBe("/articles/page/1");
    }
  });

  it("sends old /blog?q= search links to the search page when search is on", () => {
    const config = createBlogConfig({
      ...baseInput,
      search: { enabled: true, queryParam: "search" },
    });

    expect(getBlogRedirects(config)).toEqual([
      {
        source: "/blog",
        destination: "/blog/search",
        permanent: true,
        has: [{ type: "query", key: "search" }],
      },
    ]);
  });

  it("adds no redirect when the search path is the blog index path", () => {
    expect(
      getBlogRedirects({ routes: { searchPath: "/blog/" }, search: { enabled: true } }),
    ).toEqual([]);
  });

  it("accepts just the route and search settings, for next.config", () => {
    expect(
      getBlogRedirects({ routes: { basePath: "/news" }, search: { enabled: true } }),
    ).toEqual([
      {
        source: "/news",
        destination: "/news/search",
        permanent: true,
        has: [{ type: "query", key: "q" }],
      },
    ]);
  });
});

describe("createBlogConfig routes", () => {
  it("rejects a search path that is the blog index path when search is on", () => {
    expect(() =>
      createBlogConfig({
        ...baseInput,
        routes: { basePath: "/news", searchPath: "news/" },
        search: { enabled: true },
      }),
    ).toThrow(/routes\.searchPath can't be the blog index path/);
  });

  it("allows it while search is off, since no search page exists", () => {
    expect(() =>
      createBlogConfig({ ...baseInput, routes: { searchPath: "/blog" } }),
    ).not.toThrow();
  });
});

describe("createBlogConfig content", () => {
  it("explains how to migrate from the removed admindoor shorthand", () => {
    expect(() =>
      createBlogConfig({
        ...baseInput,
        content: { type: "admindoor", apiUrl: "https://x.example" },
      } as unknown as Parameters<typeof createBlogConfig>[0]),
    ).toThrow(/createAdmindoorSource/);
  });

  it("rejects content without getPosts", () => {
    expect(() =>
      createBlogConfig({
        ...baseInput,
        content: {},
      } as unknown as Parameters<typeof createBlogConfig>[0]),
    ).toThrow(/getPosts/);
  });
});

describe("createBlogConfig share options", () => {
  it("accepts share and utm options and keeps functions", () => {
    const getUrl = (_post: unknown, url: string) => url;
    const config = createBlogConfig({
      ...baseInput,
      postPage: {
        share: {
          enabled: true,
          platforms: ["whatsapp", "email"],
          getUrl,
          utm: { campaign: "c", content: () => "x", sources: { x: "twitter" } },
        },
      },
    });

    expect(config.postPage?.share?.platforms).toEqual(["whatsapp", "email"]);
    expect(config.postPage?.share?.getUrl).toBe(getUrl);
    expect(typeof config.postPage?.share?.utm?.content).toBe("function");
  });

  it("accepts validation.onInvalidPost and rejects unknown values", () => {
    expect(
      createBlogConfig({ ...baseInput, validation: { onInvalidPost: "fail" } })
        .validation,
    ).toEqual({ onInvalidPost: "fail" });
    expect(() =>
      createBlogConfig({
        ...baseInput,
        validation: { onInvalidPost: "warn" as never },
      }),
    ).toThrow();
  });

  it("rejects invalid share options", () => {
    expect(() =>
      createBlogConfig({
        ...baseInput,
        postPage: { share: { platforms: ["myspace" as never] } },
      }),
    ).toThrow();
    expect(() =>
      createBlogConfig({
        ...baseInput,
        postPage: { share: { getUrl: "nope" as never } },
      }),
    ).toThrow();
    expect(() =>
      createBlogConfig({
        ...baseInput,
        postPage: { share: { utm: { sources: { bogus: "x" } as never } } },
      }),
    ).toThrow();
  });
});
