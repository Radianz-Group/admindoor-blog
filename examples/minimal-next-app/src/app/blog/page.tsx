import { createBlogIndexPage } from "admindoor-blog/next";

import { blogConfig } from "@/lib/blog-config";
import { listingUi } from "@/lib/blog-ui";

// /blog: the blog index, which is listing page 1.
const indexPage = createBlogIndexPage(blogConfig, { ui: listingUi });

export const generateMetadata = indexPage.generateMetadata;
export default indexPage.default;
