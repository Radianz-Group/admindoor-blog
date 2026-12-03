import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";

import { BlogListingPage } from "../components/blog-listing-page";
import { DEFAULT_POSTS_PER_PAGE } from "../constants";
import type { BlogListingUi } from "../components/ui-types";
import type { BlogConfig } from "../core/config-schema";
import { getSharedBlogDataLayer } from "../core/create-data-layer";
import {
  getPostsForPage,
  getTotalPages,
  isValidPage,
  parsePageNumber,
} from "../core/pagination";
import { formatPageTitle } from "../seo/helpers";
import { buildListingMetadata } from "../seo/listing-metadata";
import { getListingPageUrl } from "./paths";

interface BlogListingPageParams {
  params: Promise<{
    page: string;
  }>;
}

export interface CreateBlogListingPageOptions {
  ui?: BlogListingUi;
}

function createListingRenderer(
  config: BlogConfig,
  options: CreateBlogListingPageOptions,
) {
  const dataLayer = getSharedBlogDataLayer(config);
  const postsPerPage = config.listing?.postsPerPage ?? DEFAULT_POSTS_PER_PAGE;

  async function getTotalPageCount(): Promise<number> {
    const posts = await dataLayer.getAllPosts();
    return getTotalPages(posts.length, postsPerPage);
  }

  async function render(page: number) {
    const posts = await dataLayer.getAllPosts();
    const totalPages = getTotalPages(posts.length, postsPerPage);

    if (!isValidPage(page, totalPages)) {
      notFound();
    }

    return (
      <BlogListingPage
        config={config}
        posts={getPostsForPage(posts, page, postsPerPage)}
        currentPage={page}
        totalPages={totalPages}
        ui={options.ui}
      />
    );
  }

  return { getTotalPageCount, render };
}

/**
 * Blog index, `app/blog/page.tsx`: listing page 1. An empty blog renders the
 * listing's empty message.
 */
export function createBlogIndexPage(
  config: BlogConfig,
  options: CreateBlogListingPageOptions = {},
) {
  const listing = createListingRenderer(config, options);

  return {
    generateMetadata: async (): Promise<Metadata> =>
      buildListingMetadata(config, 1, await listing.getTotalPageCount()),

    default: async function BlogIndexRoute() {
      return listing.render(1);
    },
  };
}

/**
 * Listing pages 2 and up, `app/blog/p/[page]/page.tsx`. Page 1 lives at the
 * blog index, so `/blog/p/1` permanently redirects there. It stays in
 * `generateStaticParams` so the list is never empty (static export and
 * Cache Components reject an empty list) and old links keep working.
 */
export function createBlogListingPage(
  config: BlogConfig,
  options: CreateBlogListingPageOptions = {},
) {
  const listing = createListingRenderer(config, options);
  const notFoundTitle = () => ({ title: formatPageTitle(config, "Blog not found") });

  return {
    generateStaticParams: async () => {
      const totalPages = await listing.getTotalPageCount();

      return Array.from({ length: totalPages }, (_, index) => ({
        page: String(index + 1),
      }));
    },

    generateMetadata: async ({ params }: BlogListingPageParams): Promise<Metadata> => {
      const { page: pageParam } = await params;
      const page = parsePageNumber(pageParam);
      const totalPages = await listing.getTotalPageCount();

      if (!page || !isValidPage(page, totalPages)) {
        return notFoundTitle();
      }

      return buildListingMetadata(config, page, totalPages);
    },

    default: async function BlogListingRoute({ params }: BlogListingPageParams) {
      const { page: pageParam } = await params;
      const page = parsePageNumber(pageParam);

      if (!page) {
        notFound();
      }

      if (page === 1) {
        permanentRedirect(getListingPageUrl(config, 1));
      }

      return listing.render(page);
    },
  };
}
