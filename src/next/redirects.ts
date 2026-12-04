import type { BlogConfig } from "../core/config-schema";
import { DEFAULT_SEARCH_QUERY_PARAM } from "../constants";
import { getBlogBasePath, getBlogSearchPath } from "./paths";

type RouteCondition = {
  type: "query";
  key: string;
  value?: string;
};

export interface BlogRedirectEntry {
  source: string;
  destination: string;
  permanent: boolean;
  has?: RouteCondition[];
  missing?: RouteCondition[];
}

/** Only the route and search settings are read, so `next.config` can pass a small object. */
export type BlogRedirectsConfig = Pick<BlogConfig, "routes" | "search">;

/**
 * Redirects for `next.config` `redirects()`. With `output: "export"` Next.js
 * doesn't run them; add the same rules to your host (for example `vercel.json`).
 *
 * - `/blog?q=…` → `/blog/search?q=…` when search is on, for links to the
 *   search URL used before 2.0. The query string is kept.
 *
 * There is deliberately no `/blog/p/1` → `/blog` rule yet. 1.x sent a
 * permanent `/blog` → `/blog/p/1` redirect, which browsers cache with no
 * expiry; redirecting back would loop for returning visitors, and a redeploy
 * can't clear their caches. `/blog/p/1` renders page 1 with `/blog` as its
 * canonical URL instead. A later release adds the rule.
 */
export function getBlogRedirects(config: BlogRedirectsConfig): BlogRedirectEntry[] {
  const basePath = getBlogBasePath(config);
  const redirects: BlogRedirectEntry[] = [];

  // A search page at the blog index path would redirect to itself forever.
  if (config.search?.enabled && getBlogSearchPath(config) !== basePath) {
    redirects.push({
      source: basePath,
      destination: getBlogSearchPath(config),
      permanent: true,
      has: [
        {
          type: "query",
          key: config.search.queryParam ?? DEFAULT_SEARCH_QUERY_PARAM,
        },
      ],
    });
  }

  return redirects;
}
