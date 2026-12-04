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

// Segment config must be written in this file, so this isn't a re-export.
export const dynamicParams = false;
export const generateStaticParams = createBlogPostPage(blogConfig).generateStaticParams;

export default createBlogPostOpengraphImage(blogConfig);
