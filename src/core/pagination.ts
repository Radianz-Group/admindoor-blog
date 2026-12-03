const DEFAULT_POSTS_PER_PAGE = 12;

export function getTotalPages(
  totalPosts: number,
  postsPerPage: number = DEFAULT_POSTS_PER_PAGE,
): number {
  if (totalPosts <= 0) return 1;
  return Math.ceil(totalPosts / postsPerPage);
}

export function getPostsForPage<T>(
  posts: T[],
  page: number,
  postsPerPage: number = DEFAULT_POSTS_PER_PAGE,
): T[] {
  const start = (page - 1) * postsPerPage;
  return posts.slice(start, start + postsPerPage);
}

/**
 * Parses a listing page param. Only the canonical form is accepted (`2`, not
 * `02`, `2.0` or `+2`), so each page has exactly one URL.
 */
export function parsePageNumber(page: string): number | null {
  if (!/^[1-9]\d*$/.test(page)) return null;
  const parsed = Number(page);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/**
 * Listing page numbers are 1-based (page 1 is the blog index), while the
 * `/blog/p/[page]` param counts the pages after it: `/blog/p/1` is page 2.
 * Returns the page for a param, or null when the param isn't canonical.
 */
export function getListingPageFromParam(param: string): number | null {
  const offset = parsePageNumber(param);
  return offset === null ? null : offset + 1;
}

/** The `/blog/p/[page]` param for a listing page (2 and up): page 2 → `"1"`. */
export function getListingParamForPage(page: number): string {
  return String(page - 1);
}

export function isValidPage(page: number, totalPages: number): boolean {
  return page >= 1 && page <= totalPages;
}

export function getPageNumbers(currentPage: number, totalPages: number): number[] {
  return Array.from({ length: totalPages }, (_, index) => index + 1).filter((page) => {
    if (totalPages <= 7) return true;
    if (page === 1 || page === totalPages) return true;
    return Math.abs(page - currentPage) <= 1;
  });
}
