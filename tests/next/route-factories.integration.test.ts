import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import sampleResponse from "../fixtures/admindoor/sample-response.json";
import { createAdmindoorSource } from "../../src/adapters/admindoor/create-source";
import type { BlogContentSource } from "../../src/core/types";
import { createBlogConfig } from "../../src/next/create-blog-config";
import {
  createBlogIndexPage,
  createBlogListingPage,
} from "../../src/next/create-listing-page";
import { createBlogPostPage } from "../../src/next/create-post-page";
import { createBlogSearchPage } from "../../src/next/create-search-page";

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => {
    const rest = { ...props };
    delete rest.fill;
    delete rest.priority;
    return React.createElement("img", rest);
  },
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => React.createElement("a", { href, ...rest }, children),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  permanentRedirect: vi.fn((url: string) => {
    throw new Error(`NEXT_PERMANENT_REDIRECT:${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

/** The fixture through the Admindoor adapter's `data` option, counting loads. */
function sampleSource(): BlogContentSource & { calls: number } {
  const inner = createAdmindoorSource({ data: sampleResponse });
  const source = {
    calls: 0,
    async getPosts() {
      source.calls++;
      return inner.getPosts();
    },
  };
  return source;
}

function makeConfig(overrides: Partial<Parameters<typeof createBlogConfig>[0]> = {}) {
  return createBlogConfig({
    site: { name: "Test Site", url: "https://www.example.com" },
    content: sampleSource(),
    listing: { title: "Blog", subtitle: "Latest posts" },
    ...overrides,
  });
}

beforeEach(() => {
  // The fixture's invalid post is left out with a console error on every load.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("route factories", () => {
  it("shares one data layer cache across listing and post factories", async () => {
    const source = sampleSource();
    const config = makeConfig({ content: source });

    await createBlogListingPage(config).generateStaticParams();
    await createBlogPostPage(config).generateStaticParams();
    await createBlogIndexPage(config).generateMetadata();

    expect(source.calls).toBe(1);
  });

  it("lists page 1 in listing static params so the list is never empty", async () => {
    const params = await createBlogListingPage(makeConfig()).generateStaticParams();

    expect(params).toEqual([{ page: "1" }]);
  });

  // No redirect: 1.x cached a permanent /blog → /blog/p/1 in browsers, so
  // redirecting back would loop. Page 1 renders, canonical to /blog.
  it("renders page 1 at /blog/p/1 with /blog as canonical, without redirecting", async () => {
    const listing = createBlogListingPage(makeConfig());
    const params = Promise.resolve({ page: "1" });

    const html = renderToStaticMarkup(await listing.default({ params }));
    const metadata = await listing.generateMetadata({ params });

    expect(html).toContain("First Post");
    expect(metadata).toMatchObject({ alternates: { canonical: "/blog" } });
  });

  it("returns 404 for non-canonical and out-of-range page params", async () => {
    const listing = createBlogListingPage(makeConfig());

    for (const page of ["01", "1.0", "+2", "abc", "2"]) {
      await expect(
        listing.default({ params: Promise.resolve({ page }) }),
      ).rejects.toThrow("NEXT_NOT_FOUND");
    }
  });

  it("renders page 1 at the blog index with /blog as canonical", async () => {
    const index = createBlogIndexPage(makeConfig());
    const metadata = await index.generateMetadata();
    const html = renderToStaticMarkup(await index.default());

    expect(metadata).toMatchObject({
      title: { absolute: "Blog - Test Site" },
      description: "Latest posts",
      alternates: { canonical: "/blog" },
    });
    expect(html).toContain("First Post");
    expect(html).toContain('href="/blog/first-post"');
  });

  it("gives listing card dates an ISO dateTime and a formatted label", async () => {
    const html = renderToStaticMarkup(
      await createBlogIndexPage(makeConfig()).default(),
    );

    expect(html).toContain(
      '<time class="shrink-0" dateTime="2024-01-15T00:00:00.000Z">',
    );
    expect(html).toContain(">15 January 2024</time>");
    expect(html).not.toMatch(/dateTime="\d{1,2} [A-Z]/);
  });

  it("labels the post page publish date, with an ISO dateTime", async () => {
    const html = renderToStaticMarkup(
      await createBlogPostPage(makeConfig()).default({
        params: Promise.resolve({ slug: "second-post" }),
      }),
    );

    expect(html).toContain(
      'Published on <span aria-hidden="true">-</span> <time dateTime="2024-03-10T00:00:00.000Z">10 Mar 2024</time>',
    );
    // Never edited, so no updated date.
    expect(html).not.toContain("Last updated");
  });

  it("shows the updated date after the publish date on an edited post", async () => {
    const html = renderToStaticMarkup(
      await createBlogPostPage(makeConfig()).default({
        params: Promise.resolve({ slug: "first-post" }),
      }),
    );

    expect(html).toMatch(
      /Published on <span aria-hidden="true">-<\/span> <time dateTime="2024-01-15T00:00:00.000Z">15 Jan 2024<\/time><\/span><span[^>]*>Last updated <span aria-hidden="true">-<\/span> <time dateTime="2024-02-01T00:00:00.000Z">01 Feb 2024<\/time>/,
    );
  });

  it("uses custom date labels", async () => {
    const html = renderToStaticMarkup(
      await createBlogPostPage(makeConfig(), {
        ui: { publishedLabel: "Posted", updatedLabel: "Edited" },
      }).default({ params: Promise.resolve({ slug: "first-post" }) }),
    );

    expect(html).toContain("Posted <span");
    expect(html).toContain("Edited <span");
  });

  it("links pagination page 1 to the blog index", async () => {
    const config = makeConfig({ listing: { title: "Blog", postsPerPage: 1 } });
    const html = renderToStaticMarkup(
      await createBlogListingPage(config).default({
        params: Promise.resolve({ page: "2" }),
      }),
    );

    expect(html).toContain('href="/blog"');
    expect(html).not.toContain('href="/blog/p/1"');
  });

  it("links pagination pages 2 and up to /blog/p/{page}, including Next and the last page", async () => {
    const config = makeConfig({ listing: { title: "Blog", postsPerPage: 1 } });
    const html = renderToStaticMarkup(await createBlogIndexPage(config).default());

    expect(html).toMatch(/<a href="\/blog\/p\/2"[^>]*aria-label="Next page"/);
    // Page "2" is also the last page here.
    expect(html).toMatch(/<a href="\/blog\/p\/2"[^>]*>2<\/a>/);
    expect(html).not.toContain('href="/blog/p/1"');

    // Newest first, so page 2 holds the older post.
    const page2 = createBlogListingPage(config);
    const params = Promise.resolve({ page: "2" });
    const page2Html = renderToStaticMarkup(await page2.default({ params }));
    expect(page2Html).toContain("First Post");
    expect(page2Html).toContain('"url":"https://www.example.com/blog/p/2"');
    expect(await page2.generateMetadata({ params })).toMatchObject({
      alternates: { canonical: "/blog/p/2", prev: "/blog" },
    });
  });

  it("generates post static params from the source's slugs", async () => {
    const params = await createBlogPostPage(makeConfig()).generateStaticParams();

    expect(params.map((entry) => entry.slug).sort()).toEqual([
      "first-post",
      "second-post",
    ]);
  });

  it("renders related posts when valid related: tags resolve", async () => {
    const html = renderToStaticMarkup(
      await createBlogPostPage(makeConfig()).default({
        params: Promise.resolve({ slug: "first-post" }),
      }),
    );

    expect(html).toContain("Related posts");
    expect(html).toContain("Second Post");
  });

  it("omits related posts when no valid related: tags resolve", async () => {
    const html = renderToStaticMarkup(
      await createBlogPostPage(makeConfig()).default({
        params: Promise.resolve({ slug: "second-post" }),
      }),
    );

    expect(html).not.toContain("Related posts");
  });

  it("builds static search metadata without searchParams", async () => {
    const search = createBlogSearchPage(makeConfig({ search: { enabled: true } }));

    expect(await search.generateMetadata()).toMatchObject({
      title: { absolute: "Search - Test Site" },
      robots: { index: false, follow: true },
    });
  });

  it("renders the search shell, which submits to /blog/search", async () => {
    const search = createBlogSearchPage(makeConfig({ search: { enabled: true } }));
    const html = renderToStaticMarkup(await search.default());

    expect(html).toContain('role="search"');
    expect(html).toContain("Search articles");
  });

  it("redirects the search page to the blog index when search is off", async () => {
    await expect(createBlogSearchPage(makeConfig()).default()).rejects.toThrow(
      "NEXT_REDIRECT:/blog",
    );
  });

  it("renders the share button on the post page by default", async () => {
    const html = renderToStaticMarkup(
      await createBlogPostPage(makeConfig()).default({
        params: Promise.resolve({ slug: "first-post" }),
      }),
    );

    expect(html).toContain('data-slot="blog-share-trigger"');
    expect(html).toContain("Share");
  });

  it("omits the share button when share is disabled", async () => {
    const disabled = makeConfig({ postPage: { share: { enabled: false } } });
    const html = renderToStaticMarkup(
      await createBlogPostPage(disabled).default({
        params: Promise.resolve({ slug: "first-post" }),
      }),
    );

    expect(html).not.toContain("blog-share-trigger");
  });

  it("applies class name overrides to the byline and share trigger", async () => {
    const post = createBlogPostPage(makeConfig(), {
      ui: {
        classNames: {
          meta: "meta-override",
          date: "date-override",
          share: { trigger: "trigger-override" },
        },
      },
    });
    const html = renderToStaticMarkup(
      await post.default({ params: Promise.resolve({ slug: "first-post" }) }),
    );

    expect(html).toContain("meta-override");
    expect(html).toContain("date-override");
    expect(html).toContain("trigger-override");
  });
});
