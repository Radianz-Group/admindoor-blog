import type { BlogContentSource, BlogPost } from "../../core/types";
import type { AdmindoorContentResponse } from "./api-types";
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

/** A blog API payload, or a function that returns one. */
export type AdmindoorContentInput =
  | AdmindoorContentResponse
  | (() => AdmindoorContentResponse | Promise<AdmindoorContentResponse>);

export interface AdmindoorSourceOptions
  extends AdmindoorEndpointOptions, AdmindoorFetchOptions {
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

/**
 * Fetches the raw blog API payload, once per build (see `fetchAdmindoorJsonOnce`).
 * Use it with `createAdmindoorSource({ data })` to change posts before the
 * package normalizes them.
 */
export async function fetchAdmindoorBlogContent(
  options: AdmindoorEndpointOptions & AdmindoorFetchOptions,
): Promise<AdmindoorContentResponse> {
  const payload = await fetchAdmindoorJsonOnce(resolveApiUrl(options), options);
  assertContentResponse(payload);
  return payload;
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
