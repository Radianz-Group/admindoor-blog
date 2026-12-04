import { createBlogListingPage } from "admindoor-blog/next";

import { blogConfig } from "@/lib/blog-config";
import { listingUi } from "@/lib/blog-ui";

// /blog/p/2 and up. /blog/p/1 also renders page 1, canonical to /blog (no redirect yet).
const listingPage = createBlogListingPage(blogConfig, { ui: listingUi });

// Must be a literal here: Next.js reads it from the file, not at runtime.
// Pages that weren't built at build time return 404.
export const dynamicParams = false;
export const generateStaticParams = listingPage.generateStaticParams;
export const generateMetadata = listingPage.generateMetadata;
export default listingPage.default;
