import { parsePostDate } from "./dates";
import { claimOncePerBuild } from "./report-once";
import type { BlogPost } from "./types";

/** Lowercase letters and digits in hyphen-separated words, e.g. `my-first-post`. */
export const CLEAN_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface PostIssue {
  slug: string;
  title: string;
  /** What's wrong, e.g. `its body is empty`. */
  reason: string;
  /**
   * True when the post can't be published: it's left out of the blog, or the
   * build fails (see `validation.onInvalidPost`). False when it was kept.
   */
  dropped: boolean;
}

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** True when the HTML has visible text or media. */
function hasBody(html: unknown): boolean {
  if (typeof html !== "string") return false;
  if (/<(img|picture|video|audio|iframe|svg|embed|object)\b/i.test(html)) return true;
  return (
    html
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;|&#160;/gi, "")
      .trim() !== ""
  );
}

function slugProblem(slug: string, reserved: Set<string>): string | undefined {
  if (!slug.trim()) return "it has no slug";
  if (slug !== slug.trim()) return "the slug starts or ends with whitespace";
  if (slug === "." || slug === "..") return "the slug is a relative path";
  if (/[/\\?#]/.test(slug)) return 'the slug contains "/", "\\", "?" or "#"';
  if (reserved.has(slug)) return "a blog route already uses this slug";
  return undefined;
}

/** Why the post can't be published, slug duplicates aside. */
function postProblems(post: BlogPost, reserved: Set<string>): string[] {
  const problems: string[] = [];
  const slug = typeof post.slug === "string" ? post.slug : "";
  const slugIssue = slugProblem(slug, reserved);
  if (slugIssue) problems.push(slugIssue);
  if (!hasText(post.title)) problems.push("it has no title");
  if (!hasText(post.excerpt)) problems.push("it has no excerpt");
  if (!hasBody(post.content)) problems.push("its body is empty");
  if (!hasText(post.publishedAt)) {
    problems.push("it has no publish date");
  } else if (parsePostDate(post.publishedAt) === undefined) {
    problems.push(
      `its publish date ${JSON.stringify(post.publishedAt)} isn't a valid date`,
    );
  }
  return problems;
}

/**
 * The validation layer every content source goes through at build time.
 *
 * Leaves out a post with no usable slug (empty, containing `/`, `\`, `?` or
 * `#`, or taken by a blog route), a slug an earlier post already uses, no
 * title or excerpt, an empty body, or a missing or invalid publish date.
 *
 * Keeps, and reports, a post whose slug isn't lowercase-and-hyphens (its URL
 * is percent-encoded) or whose `updatedAt` isn't a valid date (it's removed).
 */
export function validatePosts<T extends BlogPost>(
  posts: T[],
  reservedSlugs: string[] = [],
): { posts: T[]; issues: PostIssue[] } {
  const reserved = new Set(reservedSlugs);
  const seen = new Set<string>();
  const kept: T[] = [];
  const issues: PostIssue[] = [];

  for (const post of posts) {
    const slug = typeof post.slug === "string" ? post.slug : "";
    const title = typeof post.title === "string" ? post.title : "";
    const problems = postProblems(post, reserved);
    if (!problems.length && seen.has(slug)) {
      problems.push("an earlier post already uses this slug");
    }

    if (problems.length) {
      issues.push({ slug, title, reason: problems.join("; "), dropped: true });
      continue;
    }

    seen.add(slug);
    let checked = post;

    if (post.updatedAt !== undefined && parsePostDate(post.updatedAt) === undefined) {
      issues.push({
        slug,
        title,
        reason: `its updatedAt ${JSON.stringify(post.updatedAt)} isn't a valid date, so it's ignored`,
        dropped: false,
      });
      checked = { ...post, updatedAt: undefined };
    }

    if (!CLEAN_SLUG_PATTERN.test(slug)) {
      issues.push({
        slug,
        title,
        reason:
          "the slug isn't lowercase letters, digits and hyphens; its URL is percent-encoded",
        dropped: false,
      });
    }

    kept.push(checked);
  }

  return { posts: kept, issues };
}

/**
 * What to do with a post that can't be published: leave it out and keep
 * building (`"drop"`, the default), or fail the build (`"fail"`).
 */
export type InvalidPostAction = "drop" | "fail";

function describeIssuePost(issue: PostIssue): string {
  return `post ${JSON.stringify(issue.title)} (slug ${JSON.stringify(issue.slug)})`;
}

/** One build-log line per issue, prefixed so it's easy to find. */
export function formatPostIssue(
  issue: PostIssue,
  onInvalidPost: InvalidPostAction = "drop",
): string {
  const action = !issue.dropped
    ? "Kept"
    : onInvalidPost === "fail"
      ? "Can't publish"
      : "Left out";
  return `[admindoor-blog] ${action} ${describeIssuePost(issue)}: ${issue.reason}.`;
}

/**
 * Logs posts that can't be published with `console.error`, and posts kept
 * with changes with `console.warn`. The same set of issues is logged once
 * per `next build`, not once per build worker.
 */
export function reportPostIssues(
  issues: PostIssue[],
  onInvalidPost: InvalidPostAction = "drop",
): void {
  if (!issues.length) return;
  const lines = issues.map((issue) => formatPostIssue(issue, onInvalidPost));
  if (!claimOncePerBuild(lines.join("\n"))) return;

  issues.forEach((issue, index) => {
    if (issue.dropped) console.error(lines[index]);
    else console.warn(lines[index]);
  });
}

/**
 * Throws one error listing the posts that can't be published, if there are
 * any. Used when `validation.onInvalidPost` is `"fail"`.
 */
export function assertAllPostsPublishable(issues: PostIssue[]): void {
  const invalid = issues.filter((issue) => issue.dropped);
  if (!invalid.length) return;

  const count = invalid.length === 1 ? "1 post" : `${invalid.length} posts`;
  throw new Error(
    `[admindoor-blog] ${count} can't be published:\n` +
      invalid
        .map((issue) => `  - ${describeIssuePost(issue)}: ${issue.reason}.`)
        .join("\n") +
      '\nFix them at the source, or set validation.onInvalidPost to "drop" to build without them.',
  );
}
