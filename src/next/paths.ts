import type { BlogConfig } from "../core/config-schema";
import type { BlogPost } from "../core/types";
import type { ShareUtm } from "../components/share-links";
import {
  DEFAULT_BLOG_BASE_PATH,
  DEFAULT_BLOG_LISTING_PATH,
  DEFAULT_SEARCH_QUERY_PARAM,
} from "../constants";

/**
 * The parts of the config that URL helpers need; a full `BlogConfig` also
 * fits. Spelled out rather than picked from `BlogConfig`, because the config
 * schema uses these helpers to check `routes`.
 */
export interface BlogRoutesConfig {
  routes?: {
    basePath?: string;
    listingPath?: string;
    searchPath?: string;
  };
}

function normalizePath(path: string, fallback: string): string {
  const trimmed = path.trim();
  if (!trimmed) return fallback;

  const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeading.replace(/\/+$/, "") || fallback;
}

/** Path of the blog index (listing page 1). Posts live under it: `{basePath}/{slug}`. */
export function getBlogBasePath(config: BlogRoutesConfig): string {
  return normalizePath(
    config.routes?.basePath ?? DEFAULT_BLOG_BASE_PATH,
    DEFAULT_BLOG_BASE_PATH,
  );
}

/** Prefix for listing pages 2 and up: `{listingPath}/{page}`. */
export function getListingBasePath(config: BlogRoutesConfig): string {
  return normalizePath(
    config.routes?.listingPath ?? DEFAULT_BLOG_LISTING_PATH,
    DEFAULT_BLOG_LISTING_PATH,
  );
}

/** Path of the search page. Defaults to `{basePath}/search`. */
export function getBlogSearchPath(config: BlogRoutesConfig): string {
  const fallback = `${getBlogBasePath(config)}/search`;
  return normalizePath(config.routes?.searchPath ?? fallback, fallback);
}

/** Post URL. The slug is percent-encoded, so any slug that survives validation is a valid path. */
export function getPostUrl(config: BlogRoutesConfig, slug: string): string {
  return `${getBlogBasePath(config)}/${encodeURIComponent(slug)}`;
}

/** Listing page URL. Page 1 is the blog index itself (`/blog`), later pages are `/blog/p/{page}`. */
export function getListingPageUrl(config: BlogRoutesConfig, page: number): string {
  return page <= 1 ? getBlogBasePath(config) : `${getListingBasePath(config)}/${page}`;
}

export function getBlogSearchUrl(
  config: BlogRoutesConfig & Pick<BlogConfig, "search">,
  query: string,
): string {
  const searchParams = new URLSearchParams({
    [config.search?.queryParam ?? DEFAULT_SEARCH_QUERY_PARAM]: query,
  });
  return `${getBlogSearchPath(config)}?${searchParams.toString()}`;
}

/**
 * Slugs a post can't use because a blog route already owns that path: `p`
 * (listing pages), and `search` when search is on, with the default routes.
 */
export function getReservedPostSlugs(
  config: BlogRoutesConfig & Partial<Pick<BlogConfig, "search">>,
): string[] {
  const basePrefix = `${getBlogBasePath(config)}/`;
  const reserved = new Set<string>();
  const routePaths = [getListingBasePath(config)];
  if (config.search?.enabled) routePaths.push(getBlogSearchPath(config));

  for (const path of routePaths) {
    if (!path.startsWith(basePrefix)) continue;
    const [segment] = path.slice(basePrefix.length).split("/");
    if (segment) reserved.add(segment);
  }

  return [...reserved];
}

/**
 * Absolute URL used by the share button. Defaults to `site.url` + post path;
 * `postPage.share.getUrl` can override it (empty/invalid results fall back).
 */
export function getPostShareUrl(config: BlogConfig, post: BlogPost): string {
  const defaultUrl = `${config.site.url.replace(/\/+$/, "")}${getPostUrl(config, post.slug)}`;
  const resolved = config.postPage?.share?.getUrl?.(post, defaultUrl)?.trim();
  return resolved || defaultUrl;
}

/**
 * UTM settings for share links, or undefined when tagging is off.
 * Off unless `postPage.share.utm.enabled` is true.
 */
export function getPostShareUtm(
  config: BlogConfig,
  post: BlogPost,
): ShareUtm | undefined {
  const utm = config.postPage?.share?.utm;
  if (!utm?.enabled) return undefined;
  const content = typeof utm.content === "function" ? utm.content(post) : utm.content;
  return {
    medium: utm.medium,
    campaign: utm.campaign,
    term: utm.term,
    content: content || post.slug,
    sources: utm.sources,
    mediums: utm.mediums,
  };
}
