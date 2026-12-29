import { isDeepStrictEqual } from "node:util";

import { claimOncePerBuild } from "../../core/report-once";
import type { BlogContentSource, BlogPost } from "../../core/types";
import type { AdmindoorBlogPost, AdmindoorContentResponse } from "./api-types";
import { getAdmindoorBlogApiUrl } from "./endpoints";
import { fetchAdmindoorJsonOnce, type AdmindoorFetchOptions } from "./fetch-once";
import { normalizeAdmindoorPost, sortPostsByDate } from "./normalize";

/** Where the adapter gets the blog API URL from: a project ID or a full URL. */
export interface AdmindoorEndpointOptions {
  /** Admindoor project ID. The URL is `https://app.admindoor.com/api/v1/{projectId}/content/blog`. */
  projectId?: string;
  /** Full blog API URL. Takes precedence over `projectId`. */
  apiUrl?: string;
}

export interface AdmindoorPagingOptions {
  /**
   * Posts per API request, sent as `limit`. Every post is fetched whatever the
   * size; this only changes how many requests that takes. Default 100, the most
   * Admindoor allows. Posts carry their full content, so lower it if responses
   * are too large or slow. Not the number of posts on a listing page: that's
   * `listing.postsPerPage`.
   */
  pageSize?: number;
}

/** A blog API payload, or a function that returns one. */
export type AdmindoorContentInput =
  | AdmindoorContentResponse
  | (() => AdmindoorContentResponse | Promise<AdmindoorContentResponse>);

export interface AdmindoorSourceOptions
  extends AdmindoorEndpointOptions, AdmindoorPagingOptions, AdmindoorFetchOptions {
  /**
   * Your own copy of the blog API payload. When set, the adapter doesn't
   * fetch: it only normalizes what you pass. Use it to fetch yourself, to read
   * a snapshot from disk, or to change posts before the package sees them
   * (see `fetchAdmindoorBlogContent`).
   */
  data?: AdmindoorContentInput;
}

function resolveApiUrl(options: AdmindoorEndpointOptions): string {
  const apiUrl = options.apiUrl?.trim();
  if (apiUrl) return apiUrl;
  if (options.projectId?.trim()) return getAdmindoorBlogApiUrl(options.projectId);
  throw new Error(
    "[admindoor-blog] The Admindoor source needs a projectId, an apiUrl or data. " +
      "Check that the project ID environment variable is set.",
  );
}

function assertContentResponse(
  value: unknown,
): asserts value is AdmindoorContentResponse {
  if (
    typeof value !== "object" ||
    value === null ||
    !Array.isArray((value as AdmindoorContentResponse).blogs)
  ) {
    throw new Error(
      '[admindoor-blog] The Admindoor blog payload has no "blogs" array. ' +
        "Check the API URL or the data you passed.",
    );
  }
}

/** The most posts Admindoor returns per request. */
const DEFAULT_PAGE_SIZE = 100;

function resolvePageSize(options: AdmindoorPagingOptions): number {
  const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;
  if (!Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new Error(
      `[admindoor-blog] pageSize must be a positive whole number, not ${pageSize}.`,
    );
  }
  return pageSize;
}

function getPageUrl(apiUrl: string, page: number, pageSize: number): string {
  const url = new URL(apiUrl);
  url.searchParams.set("limit", String(pageSize));
  url.searchParams.set("page", String(page));
  return url.toString();
}

/**
 * A full page with no `hasMore` may not be the last one. Fetching stops there,
 * so say that posts may be missing.
 */
function warnIfMaybeIncomplete(
  payload: AdmindoorContentResponse,
  url: string,
  pageSize: number,
): void {
  const count = payload.blogs?.length ?? 0;
  if (typeof payload.hasMore === "boolean" || count < pageSize) return;

  const message =
    `[admindoor-blog] ${url} returned ${count} posts without saying whether there ` +
    'are more (no "hasMore"), so older posts may be missing. Check the API URL.';
  if (claimOncePerBuild(message)) console.warn(message);
}

/**
 * Fetches the raw blog API payload with every post, once per build (see
 * `fetchAdmindoorJsonOnce`). Requests pages until `hasMore` is false.
 * Use it with `createAdmindoorSource({ data })` to change posts before the
 * package normalizes them.
 */
export async function fetchAdmindoorBlogContent(
  options: AdmindoorEndpointOptions & AdmindoorPagingOptions & AdmindoorFetchOptions,
): Promise<AdmindoorContentResponse> {
  const apiUrl = resolveApiUrl(options);
  const pageSize = resolvePageSize(options);
  const blogs: AdmindoorBlogPost[] = [];
  /** Posts of earlier pages, by slug. */
  const seen = new Map<string | undefined, AdmindoorBlogPost[]>();

  for (let page = 1; ; page++) {
    const url = getPageUrl(apiUrl, page, pageSize);
    const payload = await fetchAdmindoorJsonOnce(url, options);
    assertContentResponse(payload);
    const pageBlogs = payload.blogs ?? [];

    // A post published between two requests moves the rest down, so a page can
    // start with posts the previous one ended with. Only exact repeats are
    // skipped: different posts sharing a slug are left for validation to report.
    blogs.push(
      ...pageBlogs.filter(
        (post) =>
          !seen.get(post.urlSlug)?.some((earlier) => isDeepStrictEqual(earlier, post)),
      ),
    );

    if (payload.hasMore !== true) {
      warnIfMaybeIncomplete(payload, url, pageSize);
      return { ...payload, blogs };
    }

    // A server that ignores `page` would otherwise be asked forever.
    if (pageBlogs.every((post) => seen.has(post.urlSlug))) {
      throw new Error(
        `[admindoor-blog] Admindoor says there are more posts, but ${url} returned no new ones.`,
      );
    }
    for (const post of pageBlogs) {
      seen.set(post.urlSlug, [...(seen.get(post.urlSlug) ?? []), post]);
    }
  }
}

/**
 * Normalizes a blog API payload into posts, newest first. Posts that can't be
 * published are left out, and logged, later by the data layer's validation
 * layer (`validatePosts`).
 */
export function normalizeAdmindoorResponse(
  response: AdmindoorContentResponse,
): BlogPost[] {
  assertContentResponse(response);
  return sortPostsByDate((response.blogs ?? []).map(normalizeAdmindoorPost));
}

/**
 * Content source for Admindoor blogs.
 *
 * - `{ projectId }` or `{ apiUrl }`: the package fetches the posts once per
 *   build, retrying rate limits, with no page made dynamic.
 * - `{ data }`: you supply the payload and the package only normalizes it.
 *
 * A string is read as `{ apiUrl }`.
 */
export function createAdmindoorSource(
  options: AdmindoorSourceOptions | string,
): BlogContentSource {
  const resolved: AdmindoorSourceOptions =
    typeof options === "string" ? { apiUrl: options } : options;

  return {
    async getPosts() {
      if (resolved.data !== undefined) {
        const data =
          typeof resolved.data === "function" ? await resolved.data() : resolved.data;
        return normalizeAdmindoorResponse(data);
      }

      return normalizeAdmindoorResponse(await fetchAdmindoorBlogContent(resolved));
    },
  };
}
