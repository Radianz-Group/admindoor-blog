import { afterEach, describe, expect, it, vi } from "vitest";

import { clearClaimedReports } from "../../src/core/report-once";
import type { BlogPost } from "../../src/core/types";
import {
  assertAllPostsPublishable,
  formatPostIssue,
  reportPostIssues,
  validatePosts,
} from "../../src/core/validate-posts";

function post(overrides: Partial<BlogPost> = {}): BlogPost {
  return {
    slug: "a-post",
    title: "A Post",
    excerpt: "Excerpt",
    content: "<p>Body</p>",
    publishedAt: "2024-06-15T00:00:00.000Z",
    ...overrides,
  };
}

/** The reason the single post was flagged. */
function reasonFor(overrides: Partial<BlogPost>, reserved: string[] = []): string {
  const { issues } = validatePosts([post(overrides)], reserved);
  expect(issues).toHaveLength(1);
  return issues[0].reason;
}

afterEach(() => {
  vi.restoreAllMocks();
  clearClaimedReports();
});

describe("validatePosts", () => {
  it("keeps valid posts untouched, with no issues", () => {
    const valid = post({ updatedAt: "2024-07-01T00:00:00.000Z" });

    expect(validatePosts([valid])).toEqual({ posts: [valid], issues: [] });
  });

  it("leaves out posts with an unusable slug", () => {
    expect(reasonFor({ slug: "" })).toBe("it has no slug");
    expect(reasonFor({ slug: " a" })).toBe("the slug starts or ends with whitespace");
    expect(reasonFor({ slug: ".." })).toBe("the slug is a relative path");
    expect(reasonFor({ slug: "a/b" })).toBe('the slug contains "/", "\\", "?" or "#"');
    expect(reasonFor({ slug: "search" }, ["p", "search"])).toBe(
      "a blog route already uses this slug",
    );
  });

  it("leaves out posts with no title or excerpt", () => {
    expect(reasonFor({ title: "  " })).toBe("it has no title");
    expect(reasonFor({ excerpt: "" })).toBe("it has no excerpt");
  });

  it("leaves out posts with an empty body", () => {
    for (const content of ["", "<p></p>", "<p> &nbsp; </p><hr>", undefined as never]) {
      expect(reasonFor({ content })).toBe("its body is empty");
    }
  });

  it("keeps a body with only media", () => {
    const { issues } = validatePosts([
      post({ content: '<p><img src="https://cdn.example.com/a.jpg" alt=""></p>' }),
    ]);

    expect(issues).toEqual([]);
  });

  it("leaves out posts with a missing or invalid publish date", () => {
    expect(reasonFor({ publishedAt: "" })).toBe("it has no publish date");
    expect(reasonFor({ publishedAt: "18/02/2025" })).toBe(
      'its publish date "18/02/2025" isn\'t a valid date',
    );
  });

  it("lists every problem of a post in one issue", () => {
    expect(reasonFor({ slug: "", content: "", publishedAt: "" })).toBe(
      "it has no slug; its body is empty; it has no publish date",
    );
  });

  it("keeps the first post with a slug and leaves out later ones", () => {
    const { posts, issues } = validatePosts([
      post({ title: "First" }),
      post({ title: "Second" }),
    ]);

    expect(posts.map((entry) => entry.title)).toEqual(["First"]);
    expect(issues).toEqual([
      {
        slug: "a-post",
        title: "Second",
        reason: "an earlier post already uses this slug",
        dropped: true,
      },
    ]);
  });

  it("doesn't let a left-out post claim its slug", () => {
    const { posts } = validatePosts([
      post({ title: "Broken", content: "" }),
      post({ title: "Working" }),
    ]);

    expect(posts.map((entry) => entry.title)).toEqual(["Working"]);
  });

  it("keeps a post with an invalid updatedAt, without it", () => {
    const { posts, issues } = validatePosts([post({ updatedAt: "later" })]);

    expect(posts).toHaveLength(1);
    expect(posts[0].updatedAt).toBeUndefined();
    expect(issues).toEqual([
      {
        slug: "a-post",
        title: "A Post",
        reason: "its updatedAt \"later\" isn't a valid date, so it's ignored",
        dropped: false,
      },
    ]);
  });

  it("keeps a slug that only needs percent-encoding", () => {
    const { posts, issues } = validatePosts([post({ slug: "Mixed_Case" })]);

    expect(posts).toHaveLength(1);
    expect(issues[0]).toMatchObject({ dropped: false });
  });
});

describe("reportPostIssues", () => {
  it("logs left-out posts as errors and kept posts as warnings", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const dropped = {
      slug: "a",
      title: "A",
      reason: "its body is empty",
      dropped: true,
    };
    const kept = { slug: "B", title: "B", reason: "something", dropped: false };

    reportPostIssues([dropped, kept]);

    expect(error).toHaveBeenCalledWith(
      '[admindoor-blog] Left out post "A" (slug "a"): its body is empty.',
    );
    expect(warn).toHaveBeenCalledWith(formatPostIssue(kept));
    expect(formatPostIssue(kept)).toBe(
      '[admindoor-blog] Kept post "B" (slug "B"): something.',
    );
  });
});

describe("reportPostIssues once per process", () => {
  it("logs the same issues only once", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const issue = { slug: "a", title: "A", reason: "its body is empty", dropped: true };

    reportPostIssues([issue]);
    reportPostIssues([issue]);
    reportPostIssues([{ ...issue, reason: "it has no title" }]);

    expect(error).toHaveBeenCalledTimes(2);
  });

  it("labels posts that fail the build", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    reportPostIssues(
      [{ slug: "a", title: "A", reason: "its body is empty", dropped: true }],
      "fail",
    );

    expect(error).toHaveBeenCalledWith(
      '[admindoor-blog] Can\'t publish post "A" (slug "a"): its body is empty.',
    );
  });
});

describe("assertAllPostsPublishable", () => {
  it("throws one error listing every post that can't be published", () => {
    const issues = [
      { slug: "a", title: "A", reason: "its body is empty", dropped: true },
      { slug: "B", title: "B", reason: "kept", dropped: false },
      { slug: "", title: "C", reason: "it has no slug", dropped: true },
    ];

    expect(() => assertAllPostsPublishable(issues)).toThrow(
      "[admindoor-blog] 2 posts can't be published:\n" +
        '  - post "A" (slug "a"): its body is empty.\n' +
        '  - post "C" (slug ""): it has no slug.\n' +
        'Fix them at the source, or set validation.onInvalidPost to "drop" to build without them.',
    );
  });

  it("doesn't throw for kept posts", () => {
    expect(() =>
      assertAllPostsPublishable([
        { slug: "B", title: "B", reason: "x", dropped: false },
      ]),
    ).not.toThrow();
  });
});
