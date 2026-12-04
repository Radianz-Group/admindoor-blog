import type { BlogConfig } from "../core/config-schema";
import type { BlogPost } from "../core/types";

export function isHttpsUrl(value: string | undefined): value is string {
  return typeof value === "string" && value.startsWith("https://");
}

export function getSiteMetadataBase(config: BlogConfig): URL {
  return new URL(config.site.url);
}

/**
 * Full `<title>` for a blog page, from `site.titleTemplate` (default
 * `"%s - {site.name}"`). Returned as `absolute` so the host's root layout
 * title template does not add the site name a second time.
 */
export function formatPageTitle(
  config: BlogConfig,
  title: string,
): { absolute: string } {
  const template = config.site.titleTemplate ?? `%s - ${config.site.name}`;
  // A replacer function keeps `$&`, `$1` etc. in titles literal.
  return { absolute: template.replace("%s", () => title) };
}

export function getBlogPostSeoTitle(post: BlogPost): string {
  return post.seo?.title?.trim() || post.title.trim();
}

export function getBlogPostSeoDescription(post: BlogPost): string {
  return post.seo?.description?.trim() || post.excerpt.trim();
}

export function getBlogPostKeywordTags(post: BlogPost): string[] {
  return post.seo?.tags?.filter((tag) => !tag.startsWith("related:")) ?? [];
}

export function getBlogPostFeaturedImage(post: BlogPost): string | undefined {
  if (isHttpsUrl(post.seo?.featuredImage)) {
    return post.seo.featuredImage;
  }

  if (isHttpsUrl(post.imageUrl)) {
    return post.imageUrl;
  }

  return undefined;
}

/**
 * Joins a path onto `site.url` (keeping any path `site.url` has). A value that
 * is already an absolute http(s) URL, such as a `homeHref` on another domain,
 * is returned unchanged.
 */
export function toAbsoluteSiteUrl(siteUrl: string, path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = siteUrl.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

/**
 * Converts a BCP 47 locale (`en-IN`) to the `language_TERRITORY` form Open
 * Graph expects for `og:locale` (`en_IN`). A script subtag is left out, so
 * `zh-Hant-TW` becomes `zh_TW`. A value that isn't a valid locale is returned
 * trimmed.
 */
export function toOpenGraphLocale(locale: string): string {
  const trimmed = locale.trim();
  try {
    const { language, region } = new Intl.Locale(trimmed.replace(/_/g, "-"));
    return region ? `${language}_${region}` : language;
  } catch {
    return trimmed;
  }
}

/** Normalizes a Twitter/X handle to the `@name` form expected by metadata. */
export function normalizeTwitterHandle(handle: string | undefined): string | undefined {
  const trimmed = handle?.trim();
  if (!trimmed) {
    return undefined;
  }

  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
}

/** Escapes `<` so JSON-LD is safe inside `<script>` tags. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
