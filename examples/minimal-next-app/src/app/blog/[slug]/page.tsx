import { createBlogPostPage } from "admindoor-blog/next";

import { blogConfig } from "@/lib/blog-config";
import { postUi } from "@/lib/blog-ui";

const postPage = createBlogPostPage(blogConfig, { homeHref: "/", ui: postUi });

// Must be a literal here: Next.js reads it from the file, not at runtime.
// Slugs that weren't built at build time return 404.
export const dynamicParams = false;
export const generateStaticParams = postPage.generateStaticParams;
export const generateMetadata = postPage.generateMetadata;
export default postPage.default;
