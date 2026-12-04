import { createBlogSearchPage } from "admindoor-blog/next";

import { blogConfig } from "@/lib/blog-config";
import { listingUi } from "@/lib/blog-ui";

// /blog/search?q=…: a static shell; the query is read in the browser.
const searchPage = createBlogSearchPage(blogConfig, { ui: listingUi });

export const generateMetadata = searchPage.generateMetadata;
export default searchPage.default;
