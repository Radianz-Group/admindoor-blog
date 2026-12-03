import type { BlogConfig } from "../core/config-schema";
import { DEFAULT_SEARCH_QUERY_PARAM } from "../constants";
import { getBlogBasePath, getBlogSearchPath, getListingBasePath } from "./paths";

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
 * - `/blog/p/1` → `/blog`: page 1 lives at the blog index.
 * - `/blog?q=…` → `/blog/search?q=…` when search is on, for links to the
 *   search URL used before 2.0. The query string is kept.
 */
export function getBlogRedirects(config: BlogRedirectsConfig): BlogRedirectEntry[] {
  const basePath = getBlogBasePath(config);
  const redirects: BlogRedirectEntry[] = [
    {
      source: `${getListingBasePath(config)}/1`,
      destination: basePath,
      permanent: true,
    },
  ];

  if (config.search?.enabled) {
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
