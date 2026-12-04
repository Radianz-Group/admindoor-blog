import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { describe, expect, it, vi } from "vitest";

import { BlogPagination } from "../../src/components/blog-pagination";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => React.createElement("a", { href, ...rest }, children),
}));

function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"]*)"/g)].map(([, href]) => href!);
}

describe("BlogPagination", () => {
  it("links page 1 to the blog index with the default paths", () => {
    const html = renderToStaticMarkup(
      <BlogPagination currentPage={2} totalPages={3} />,
    );

    expect(hrefs(html)).toContain("/blog");
    expect(hrefs(html)).toContain("/blog/p/3");
    expect(hrefs(html)).not.toContain("/blog/p/1");
  });

  it("links page 1 under a custom base path, not to /blog", () => {
    const html = renderToStaticMarkup(
      <BlogPagination basePath="/news/p" currentPage={2} totalPages={3} />,
    );

    expect(hrefs(html)).toContain("/news/p/1");
    expect(hrefs(html)).not.toContain("/blog");
  });

  it("uses firstPageHref when given", () => {
    const html = renderToStaticMarkup(
      <BlogPagination
        basePath="/news/p"
        firstPageHref="/news"
        currentPage={2}
        totalPages={3}
      />,
    );

    expect(hrefs(html)).toContain("/news");
    expect(hrefs(html)).not.toContain("/news/p/1");
  });
});
