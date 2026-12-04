import {
  BLOG_OG_IMAGE_CONTENT_TYPE,
  BLOG_OG_IMAGE_SIZE,
  createBlogPostOpengraphImage,
  createBlogPostPage,
} from "admindoor-blog/next";

import { blogConfig } from "@/lib/blog-config";

export const alt = "Blog cover";
export const size = BLOG_OG_IMAGE_SIZE;
export const contentType = BLOG_OG_IMAGE_CONTENT_TYPE;

// Builds one image per post at build time instead of rendering on every
// request. Image routes don't inherit params from page.tsx.
export const dynamicParams = false;
export const generateStaticParams = createBlogPostPage(blogConfig).generateStaticParams;

export default createBlogPostOpengraphImage(blogConfig);
