import type { BlogPost } from "./types";

/** Lowercase letters and digits in hyphen-separated words, e.g. `my-first-post`. */
export const CLEAN_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface SlugIssue {
  slug: string;
  title: string;
  /** Why the slug was flagged. */
  reason: string;
  /** True when the post was left out of the blog; false when it was kept. */
  dropped: boolean;
}

function unroutableReason(slug: string, reserved: Set<string>): string | undefined {
  if (!slug.trim()) return "the slug is empty";
  if (slug !== slug.trim()) return "the slug starts or ends with whitespace";
  if (slug === "." || slug === "..") return "the slug is a relative path";
  if (/[/\\?#]/.test(slug)) return 'the slug contains "/", "\\", "?" or "#"';
  if (reserved.has(slug)) return "a blog route already uses this path";
  return undefined;
}

/**
 * Leaves out posts whose slug can't be a URL path segment, is taken by a blog
 * route (`p`, `search`) or repeats an earlier post's slug (the first one wins).
 * Other slugs that aren't lowercase-and-hyphens are kept and reported; their
 * URLs are percent-encoded.
 */
export function validatePostSlugs<T extends BlogPost>(
  posts: T[],
  reservedSlugs: string[],
): { posts: T[]; issues: SlugIssue[] } {
  const reserved = new Set(reservedSlugs);
  const seen = new Set<string>();
  const kept: T[] = [];
  const issues: SlugIssue[] = [];

  for (const post of posts) {
    const slug = typeof post.slug === "string" ? post.slug : "";
    const title = typeof post.title === "string" ? post.title : "";
    const dropReason =
      unroutableReason(slug, reserved) ??
      (seen.has(slug) ? "another post already uses this slug" : undefined);

    if (dropReason) {
      issues.push({ slug, title, reason: dropReason, dropped: true });
      continue;
    }

    seen.add(slug);
    kept.push(post);

    if (!CLEAN_SLUG_PATTERN.test(slug)) {
      issues.push({
        slug,
        title,
        reason:
          "the slug isn't lowercase letters, digits and hyphens; its URL is percent-encoded",
        dropped: false,
      });
    }
  }

  return { posts: kept, issues };
}

/** One warning line per issue, prefixed so it's easy to find in build logs. */
export function formatSlugIssue(issue: SlugIssue): string {
  const action = issue.dropped ? "Left out" : "Kept";
  return `[admindoor-blog] ${action} post "${issue.title}" (slug ${JSON.stringify(issue.slug)}): ${issue.reason}.`;
}
