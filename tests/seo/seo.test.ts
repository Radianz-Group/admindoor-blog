import { describe, expect, it } from "vitest";

import { normalizeAdmindoorPost } from "../../src/adapters/admindoor/normalize";
import sampleResponse from "../fixtures/admindoor/sample-response.json";
import type { AdmindoorContentResponse } from "../../src/adapters/admindoor/api-types";
import type { BlogConfig } from "../../src/core/config-schema";
import { buildListingMetadata } from "../../src/seo/listing-metadata";
import { buildBlogPostMetadata } from "../../src/seo/metadata";
import {
  formatPageTitle,
  serializeJsonLd,
  toAbsoluteSiteUrl,
  toOpenGraphLocale,
} from "../../src/seo/helpers";
import { buildSearchMetadata } from "../../src/seo/search-metadata";
import { createBlogConfig } from "../../src/next/create-blog-config";
import { generateBlogSitemapEntries } from "../../src/seo/sitemap";
import {
  buildBlogPostStructuredData,
  buildListingStructuredData,
  buildOrganizationStructuredData,
  buildWebsiteStructuredData,
} from "../../src/seo/structured-data";

const testConfig: BlogConfig = {
  site: {
    name: "Test Site",
    url: "https://www.example.com",
    logoUrl: "https://www.example.com/logo.png",
    description: "Expert perspectives on finance and advisory.",
    legalName: "Test Site LLC",
    sameAs: [
      "https://twitter.com/testsite",
      "https://www.linkedin.com/company/testsite",
    ],
    logoWidth: 512,
    logoHeight: 512,
    twitterHandle: "@testsite",
  },
  content: { getPosts: async () => [] },
  listing: {
    title: "Insights & Updates",
    subtitle: "Expert perspectives on finance and advisory.",
    postsPerPage: 12,
  },
};

const testPost = normalizeAdmindoorPost(
  (sampleResponse as AdmindoorContentResponse).blogs![0],
)!;

describe("serializeJsonLd", () => {
  it("escapes less-than characters for safe script embedding", () => {
    expect(serializeJsonLd({ name: "</script><script>alert(1)</script>" })).toBe(
      '{"name":"\\u003c/script>\\u003cscript>alert(1)\\u003c/script>"}',
    );
  });
});

describe("buildOrganizationStructuredData", () => {
  it("builds a config-driven Organization schema", () => {
    expect(buildOrganizationStructuredData(testConfig)).toEqual({
      "@context": "https://schema.org",
      "@type": "Organization",
      "@id": "https://www.example.com#organization",
      name: "Test Site",
      url: "https://www.example.com",
      legalName: "Test Site LLC",
      description: "Expert perspectives on finance and advisory.",
      logo: {
        "@type": "ImageObject",
        url: "https://www.example.com/logo.png",
        width: 512,
        height: 512,
      },
      sameAs: [
        "https://twitter.com/testsite",
        "https://www.linkedin.com/company/testsite",
      ],
    });
  });
});

describe("buildWebsiteStructuredData", () => {
  it("builds a WebSite schema linked to Organization by @id", () => {
    expect(buildWebsiteStructuredData(testConfig)).toEqual({
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": "https://www.example.com#website",
      name: "Test Site",
      url: "https://www.example.com",
      description: "Expert perspectives on finance and advisory.",
      publisher: {
        "@id": "https://www.example.com#organization",
      },
    });
  });
});

describe("buildBlogPostMetadata", () => {
  it("builds config-driven post metadata", () => {
    expect(buildBlogPostMetadata(testConfig, testPost)).toMatchInlineSnapshot(`
      {
        "alternates": {
          "canonical": "/blog/first-post",
        },
        "description": "SEO description for the first post.",
        "keywords": [
          "finance",
          "advisory",
        ],
        "metadataBase": "https://www.example.com/",
        "openGraph": {
          "authors": [
            "Jane Doe",
          ],
          "description": "SEO description for the first post.",
          "images": [
            {
              "alt": "First Post",
              "height": 630,
              "url": "/blog/first-post/opengraph-image",
              "width": 1200,
            },
          ],
          "modifiedTime": "2024-02-01T00:00:00.000Z",
          "publishedTime": "2024-01-15T00:00:00.000Z",
          "siteName": "Test Site",
          "tags": [
            "finance",
            "advisory",
          ],
          "title": "First Post SEO Title",
          "type": "article",
          "url": "https://www.example.com/blog/first-post",
        },
        "title": {
          "absolute": "First Post SEO Title - Test Site",
        },
        "twitter": {
          "card": "summary_large_image",
          "description": "SEO description for the first post.",
          "images": [
            "/blog/first-post/opengraph-image",
          ],
          "site": "@testsite",
          "title": "First Post SEO Title",
        },
      }
    `);
  });

  it("always emits og:image even when the post has no featured image", () => {
    const postWithoutSeo = normalizeAdmindoorPost(
      (sampleResponse as AdmindoorContentResponse).blogs![1],
    )!;

    expect(buildBlogPostMetadata(testConfig, postWithoutSeo)).toMatchObject({
      title: { absolute: "Second Post - Test Site" },
      description: "A newer article with rich content.",
      openGraph: {
        title: "Second Post",
        description: "A newer article with rich content.",
        type: "article",
        url: "https://www.example.com/blog/second-post",
        siteName: "Test Site",
        images: [
          {
            url: "/blog/second-post/opengraph-image",
            width: 1200,
            height: 630,
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title: "Second Post",
        description: "A newer article with rich content.",
        images: ["/blog/second-post/opengraph-image"],
        site: "@testsite",
      },
    });
  });
});

describe("buildBlogPostStructuredData", () => {
  it("falls back to opengraph-image URL when the post has no featured image", () => {
    const postWithoutCover = normalizeAdmindoorPost(
      (sampleResponse as AdmindoorContentResponse).blogs![1],
    )!;

    const [article] = buildBlogPostStructuredData(testConfig, postWithoutCover);
    expect(article.image).toEqual([
      "https://www.example.com/blog/second-post/opengraph-image",
    ]);
  });

  it("builds config-driven JSON-LD schemas", () => {
    expect(buildBlogPostStructuredData(testConfig, testPost)).toMatchInlineSnapshot(`
      [
        {
          "@context": "https://schema.org",
          "@id": "https://www.example.com/blog/first-post#article",
          "@type": "Article",
          "author": {
            "@type": "Person",
            "image": "https://cdn.example.com/jane.jpg",
            "name": "Jane Doe",
          },
          "dateModified": "2024-02-01T00:00:00.000Z",
          "datePublished": "2024-01-15T00:00:00.000Z",
          "description": "SEO description for the first post.",
          "hasPart": [
            {
              "@type": "CreativeWork",
              "name": "Key takeaway",
              "text": "Point one",
            },
            {
              "@type": "CreativeWork",
              "name": "Key takeaway",
              "text": "Point two",
            },
          ],
          "headline": "First Post SEO Title",
          "image": [
            "https://cdn.example.com/featured.jpg",
          ],
          "inLanguage": "en",
          "isPartOf": {
            "@id": "https://www.example.com/blog#blog",
            "@type": "Blog",
            "name": "Insights & Updates",
            "url": "https://www.example.com/blog",
          },
          "keywords": "finance, advisory",
          "mainEntityOfPage": {
            "@id": "https://www.example.com/blog/first-post",
            "@type": "WebPage",
          },
          "publisher": {
            "@id": "https://www.example.com#organization",
            "@type": "Organization",
            "logo": {
              "@type": "ImageObject",
              "height": 512,
              "url": "https://www.example.com/logo.png",
              "width": 512,
            },
            "name": "Test Site",
            "url": "https://www.example.com",
          },
          "url": "https://www.example.com/blog/first-post",
        },
        {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          "itemListElement": [
            {
              "@type": "ListItem",
              "item": "https://www.example.com/",
              "name": "Home",
              "position": 1,
            },
            {
              "@type": "ListItem",
              "item": "https://www.example.com/blog",
              "name": "Insights & Updates",
              "position": 2,
            },
            {
              "@type": "ListItem",
              "item": "https://www.example.com/blog/first-post",
              "name": "First Post SEO Title",
              "position": 3,
            },
          ],
        },
        {
          "@context": "https://schema.org",
          "@id": "https://www.example.com/blog/first-post#faq",
          "@type": "FAQPage",
          "mainEntity": [
            {
              "@type": "Question",
              "acceptedAnswer": {
                "@type": "Answer",
                "text": "Structured finance basics.",
              },
              "name": "What is this post about?",
            },
          ],
        },
      ]
    `);
  });

  it("uses an absolute homeHref as-is in the breadcrumb", () => {
    const breadcrumbItems = (homeHref: string) => {
      const schemas = buildBlogPostStructuredData(testConfig, testPost, { homeHref });
      const breadcrumb = schemas.find((schema) => schema["@type"] === "BreadcrumbList");
      return (breadcrumb?.itemListElement as { item: string }[]).map(
        (entry) => entry.item,
      );
    };

    expect(breadcrumbItems("https://corporate.example.org/")[0]).toBe(
      "https://corporate.example.org/",
    );
    expect(breadcrumbItems("/home")[0]).toBe("https://www.example.com/home");
  });
});

describe("toAbsoluteSiteUrl", () => {
  it("joins relative paths onto site.url, keeping its path", () => {
    expect(toAbsoluteSiteUrl("https://www.example.com/", "blog")).toBe(
      "https://www.example.com/blog",
    );
    expect(toAbsoluteSiteUrl("https://www.example.com/sub", "/blog")).toBe(
      "https://www.example.com/sub/blog",
    );
  });

  it("returns absolute http(s) URLs unchanged", () => {
    expect(
      toAbsoluteSiteUrl("https://www.example.com", "https://other.example/x"),
    ).toBe("https://other.example/x");
    expect(toAbsoluteSiteUrl("https://www.example.com", "HTTP://other.example")).toBe(
      "HTTP://other.example",
    );
  });
});

describe("buildListingStructuredData", () => {
  it("builds CollectionPage JSON-LD with post ItemList", () => {
    const posts = [
      testPost,
      normalizeAdmindoorPost((sampleResponse as AdmindoorContentResponse).blogs![1])!,
    ];

    expect(buildListingStructuredData(testConfig, posts, 1)).toMatchObject([
      {
        "@type": "CollectionPage",
        name: "Insights & Updates",
        description: "Expert perspectives on finance and advisory.",
        url: "https://www.example.com/blog",
        isPartOf: {
          "@type": "WebSite",
          "@id": "https://www.example.com#website",
          name: "Test Site",
          url: "https://www.example.com",
          publisher: {
            "@id": "https://www.example.com#organization",
          },
        },
        mainEntity: {
          "@type": "ItemList",
          itemListElement: [
            {
              "@type": "ListItem",
              position: 1,
              url: "https://www.example.com/blog/first-post",
              name: "First Post SEO Title",
            },
            {
              "@type": "ListItem",
              position: 2,
              url: "https://www.example.com/blog/second-post",
              name: "Second Post",
            },
          ],
        },
      },
    ]);
  });
});

describe("buildListingMetadata", () => {
  it("builds listing metadata for page 1", () => {
    expect(buildListingMetadata(testConfig, 1, 2)).toMatchInlineSnapshot(`
      {
        "alternates": {
          "canonical": "/blog",
          "next": "/blog/p/2",
        },
        "description": "Expert perspectives on finance and advisory.",
        "metadataBase": "https://www.example.com/",
        "openGraph": {
          "description": "Expert perspectives on finance and advisory.",
          "images": [
            {
              "alt": "Test Site logo",
              "height": 512,
              "url": "https://www.example.com/logo.png",
              "width": 512,
            },
          ],
          "siteName": "Test Site",
          "title": "Insights & Updates",
          "type": "website",
          "url": "https://www.example.com/blog",
        },
        "title": {
          "absolute": "Insights & Updates - Test Site",
        },
        "twitter": {
          "card": "summary_large_image",
          "description": "Expert perspectives on finance and advisory.",
          "images": [
            "https://www.example.com/logo.png",
          ],
          "site": "@testsite",
          "title": "Insights & Updates",
        },
      }
    `);
  });

  it("builds paginated listing metadata", () => {
    expect(buildListingMetadata(testConfig, 2, 2)).toMatchInlineSnapshot(`
      {
        "alternates": {
          "canonical": "/blog/p/2",
          "prev": "/blog",
        },
        "description": "Expert perspectives on finance and advisory.",
        "metadataBase": "https://www.example.com/",
        "openGraph": {
          "description": "Expert perspectives on finance and advisory.",
          "images": [
            {
              "alt": "Test Site logo",
              "height": 512,
              "url": "https://www.example.com/logo.png",
              "width": 512,
            },
          ],
          "siteName": "Test Site",
          "title": "Insights & Updates — Page 2",
          "type": "website",
          "url": "https://www.example.com/blog/p/2",
        },
        "title": {
          "absolute": "Insights & Updates — Page 2 - Test Site",
        },
        "twitter": {
          "card": "summary_large_image",
          "description": "Expert perspectives on finance and advisory.",
          "images": [
            "https://www.example.com/logo.png",
          ],
          "site": "@testsite",
          "title": "Insights & Updates — Page 2",
        },
      }
    `);
  });
});

describe("generateBlogSitemapEntries", () => {
  it("includes listing pages and posts with absolute URLs", () => {
    const posts = [
      testPost,
      normalizeAdmindoorPost((sampleResponse as AdmindoorContentResponse).blogs![1])!,
    ];

    expect(generateBlogSitemapEntries(testConfig, posts)).toEqual([
      { url: "https://www.example.com/blog" },
      {
        url: "https://www.example.com/blog/first-post",
        lastModified: "2024-02-01T00:00:00.000Z",
      },
      {
        url: "https://www.example.com/blog/second-post",
        lastModified: "2024-03-10T00:00:00.000Z",
      },
    ]);
  });
});

describe("page titles", () => {
  it("formats every blog title as absolute so host templates are not applied twice", () => {
    expect(buildBlogPostMetadata(testConfig, testPost).title).toEqual({
      absolute: "First Post SEO Title - Test Site",
    });
    expect(buildSearchMetadata(testConfig).title).toEqual({
      absolute: "Search - Test Site",
    });
  });

  it("uses site.titleTemplate when set", () => {
    const config: BlogConfig = {
      ...testConfig,
      site: { ...testConfig.site, titleTemplate: "%s | Test Site" },
    };

    expect(buildBlogPostMetadata(config, testPost).title).toEqual({
      absolute: "First Post SEO Title | Test Site",
    });
    expect(buildListingMetadata(config, 2, 3).title).toEqual({
      absolute: "Insights & Updates — Page 2 | Test Site",
    });
  });

  it("keeps $ sequences in titles literal", () => {
    expect(formatPageTitle(testConfig, "Save $& now $1")).toEqual({
      absolute: "Save $& now $1 - Test Site",
    });
  });

  it("rejects a titleTemplate without %s", () => {
    expect(() =>
      createBlogConfig({
        ...testConfig,
        site: { ...testConfig.site, titleTemplate: "Blog" },
      }),
    ).toThrow(/titleTemplate/);
  });
});

describe("og:locale", () => {
  it.each([
    ["en-IN", "en_IN"],
    ["en-us", "en_US"],
    ["en_HK", "en_HK"],
    ["fr", "fr"],
    ["zh-Hant-TW", "zh_TW"],
    ["sr-Latn-RS", "sr_RS"],
    ["zh-Hant", "zh"],
    [" not a locale! ", "not a locale!"],
  ])("converts %s to %s", (input, expected) => {
    expect(toOpenGraphLocale(input)).toBe(expected);
  });

  it("emits the Open Graph form on post and listing metadata", () => {
    const config: BlogConfig = { ...testConfig, locale: "en-IN" };

    expect(buildBlogPostMetadata(config, testPost).openGraph).toMatchObject({
      locale: "en_IN",
    });
    expect(buildListingMetadata(config, 1, 1).openGraph).toMatchObject({
      locale: "en_IN",
    });
  });
});
