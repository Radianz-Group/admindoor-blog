import { DEFAULT_LOCALE } from "../constants";
import { getReservedPostSlugs } from "../next/paths";
import type { BlogConfig } from "./config-schema";
import { formatPostDate } from "./dates";
import {
  assertAllPostsPublishable,
  reportPostIssues,
  validatePosts,
} from "./validate-posts";
import type { BlogPost } from "./types";

function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function createBlogDataLayer(config: BlogConfig) {
  const source = config.content;
  const locale = config.locale ?? DEFAULT_LOCALE;
  let cachedPosts: BlogPost[] | null = null;
  let inflightPosts: Promise<BlogPost[]> | null = null;

  async function loadPosts(): Promise<BlogPost[]> {
    const onInvalidPost = config.validation?.onInvalidPost ?? "drop";
    const { posts, issues } = validatePosts(
      await source.getPosts(),
      getReservedPostSlugs(config),
    );
    reportPostIssues(issues, onInvalidPost);
    if (onInvalidPost === "fail") assertAllPostsPublishable(issues);
    return posts;
  }

  async function getAllPosts(): Promise<BlogPost[]> {
    if (cachedPosts) {
      return cachedPosts;
    }

    if (!inflightPosts) {
      inflightPosts = loadPosts().then(
        (posts) => {
          cachedPosts = posts;
          inflightPosts = null;
          return posts;
        },
        (error: unknown) => {
          // Don't keep a failed load: the next call tries again.
          inflightPosts = null;
          throw error;
        },
      );
    }

    return inflightPosts;
  }

  /** Matches the raw slug or its percent-decoded form, since route params may arrive either way. */
  async function getPostBySlug(slug: string): Promise<BlogPost | undefined> {
    const posts = await getAllPosts();
    const decoded = decodePathSegment(slug);
    return posts.find((post) => post.slug === slug || post.slug === decoded);
  }

  function formatPostDateForConfig(date: string): string {
    return formatPostDate(date, locale);
  }

  return {
    getAllPosts,
    getPostBySlug,
    formatPostDate: formatPostDateForConfig,
  };
}

export type BlogDataLayer = ReturnType<typeof createBlogDataLayer>;

const sharedDataLayers = new WeakMap<BlogConfig, BlogDataLayer>();

/** Reuses one data layer (and fetch cache) per config object across route factories. */
export function getSharedBlogDataLayer(config: BlogConfig): BlogDataLayer {
  const existing = sharedDataLayers.get(config);

  if (existing) {
    return existing;
  }

  const layer = createBlogDataLayer(config);
  sharedDataLayers.set(config, layer);
  return layer;
}
