import { describe, expect, it } from "vitest";

import sampleResponse from "../../fixtures/admindoor/sample-response.json";
import type { AdmindoorContentResponse } from "../../../src/adapters/admindoor/api-types";
import {
  normalizeAdmindoorPost,
  sortPostsByDate,
} from "../../../src/adapters/admindoor/normalize";

const validRaw = {
  urlSlug: "valid-post",
  title: "Valid Post",
  excerpt: "An excerpt.",
  publishedAt: "2024-06-15T00:00:00.000Z",
};

/** `validRaw` without a publish date. */
const rest = {
  urlSlug: validRaw.urlSlug,
  title: validRaw.title,
  excerpt: validRaw.excerpt,
};

describe("normalizeAdmindoorPost", () => {
  const response = sampleResponse as AdmindoorContentResponse;
  const [firstRaw, secondRaw] = response.blogs ?? [];

  it("normalizes a full post from the fixture", () => {
    const post = normalizeAdmindoorPost(firstRaw);

    expect(post).toMatchObject({
      slug: "first-post",
      title: "First Post",
      excerpt: "An introductory article about structured finance.",
      publishedAt: "2024-01-15T00:00:00.000Z",
      updatedAt: "2024-02-01T00:00:00.000Z",
      imageUrl: "https://cdn.example.com/featured.jpg",
      author: "Jane Doe",
      authorImage: "https://cdn.example.com/jane.jpg",
      authorAbout: "Finance writer",
    });
    expect(post?.content).toContain("<p>Hello world.</p>");
    expect(post?.seo).toMatchObject({
      title: "First Post SEO Title",
      tags: ["finance", "advisory", "related:second-post"],
      keyTakeaways: ["Point one", "Point two"],
      robotsIndex: true,
    });
    expect(post?.seo?.faqs).toEqual([
      {
        question: "What is this post about?",
        answer: "Structured finance basics.",
      },
    ]);
  });

  it("normalizes TipTap links with HTTPS-only sanitization", () => {
    const post = normalizeAdmindoorPost(secondRaw);

    expect(post).toMatchObject({
      slug: "second-post",
      title: "Second Post",
    });
    expect(post?.content).toContain("<h2>Section heading</h2>");
    expect(post?.content).toContain('href="https://example.com/resource"');
    // The fixture link sets target="_blank" and no rel: both pass through as sent.
    expect(post?.content).toContain(
      '<a target="_blank" href="https://example.com/resource">this resource</a>',
    );
    expect(post?.content).not.toContain("rel=");
    expect(post?.updatedAt).toBeUndefined();
  });

  it("keeps link target and rel exactly as Admindoor sends them", () => {
    // Attribute shape taken from the live Admindoor content API.
    const link = (attrs: Record<string, unknown>, text: string) => ({
      type: "text",
      text,
      marks: [{ type: "link", attrs: { class: null, title: null, ...attrs } }],
    });
    const post = normalizeAdmindoorPost({
      urlSlug: "links",
      title: "Links",
      excerpt: "Links",
      publishedAt: "2026-01-01T00:00:00.000Z",
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              link(
                {
                  href: "https://www.site.example/blog/a",
                  target: "_blank",
                  rel: "noopener",
                },
                "own",
              ),
              link(
                {
                  href: "https://other.example/b",
                  target: "_blank",
                  rel: "noopener noreferrer",
                },
                "external",
              ),
              link({ href: "/blog/c", target: null, rel: null }, "relative"),
            ],
          },
        ],
      },
    });

    expect(post?.content).toBe(
      "<p>" +
        '<a target="_blank" rel="noopener" href="https://www.site.example/blog/a">own</a>' +
        '<a target="_blank" rel="noopener noreferrer" href="https://other.example/b">external</a>' +
        '<a href="/blog/c">relative</a>' +
        "</p>",
    );
  });

  it("maps invalid posts without judging them, for the validation layer to check", () => {
    expect(
      normalizeAdmindoorPost({ title: "Invalid Post", excerpt: "No slug." }),
    ).toMatchObject({
      slug: "",
      title: "Invalid Post",
      publishedAt: "",
    });
    expect(normalizeAdmindoorPost(null as never)).toMatchObject({
      slug: "",
      title: "",
    });
    expect(
      normalizeAdmindoorPost({ ...validRaw, publishedAt: "18/02/2025" }).publishedAt,
    ).toBe("18/02/2025");
  });

  it("falls back to createdAt only when publishedAt is missing or blank", () => {
    const createdAt = "2024-01-01T00:00:00.000Z";

    expect(normalizeAdmindoorPost({ ...rest, createdAt }).publishedAt).toBe(createdAt);
    expect(
      normalizeAdmindoorPost({ ...rest, publishedAt: " ", createdAt }).publishedAt,
    ).toBe(createdAt);
    expect(
      normalizeAdmindoorPost({ ...rest, publishedAt: "18/02/2025", createdAt })
        .publishedAt,
    ).toBe("18/02/2025");
  });

  it("drops updatedAt when it is the same moment as the publish date", () => {
    expect(
      normalizeAdmindoorPost({ ...validRaw, updatedAt: "2024-06-15T00:00:00Z" })
        .updatedAt,
    ).toBeUndefined();
    expect(
      normalizeAdmindoorPost({ ...validRaw, updatedAt: "2024-07-01T00:00:00.000Z" })
        .updatedAt,
    ).toBe("2024-07-01T00:00:00.000Z");
  });
});

describe("sortPostsByDate", () => {
  it("sorts posts newest first, with invalid dates last", () => {
    const response = sampleResponse as AdmindoorContentResponse;
    const posts = (response.blogs ?? []).map((item) => normalizeAdmindoorPost(item));
    const undated = normalizeAdmindoorPost({
      ...validRaw,
      urlSlug: "bad",
      publishedAt: "x",
    });

    const sorted = sortPostsByDate([undated, ...posts]);

    expect(sorted.map((post) => post.slug)).toEqual([
      "second-post",
      "first-post",
      "bad",
      "",
    ]);
  });
});
