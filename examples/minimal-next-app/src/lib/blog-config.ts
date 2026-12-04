import {
  createAdmindoorSource,
  type AdmindoorContentResponse,
} from "admindoor-blog/adapters/admindoor";
import { createBlogConfig } from "admindoor-blog";

import sampleResponse from "./sample-response.json";

/**
 * Live Admindoor posts when a project ID (or API URL) is set, fetched once per
 * build. Otherwise the bundled sample payload, passed with `data` so nothing
 * is fetched.
 */
function resolveContentSource() {
  const projectId = process.env.NEXT_PUBLIC_ADMINDOOR_PROJECT_ID?.trim();
  const apiUrl = process.env.BLOG_API_URL?.trim();

  if (projectId || apiUrl) {
    return createAdmindoorSource({ projectId, apiUrl });
  }

  return createAdmindoorSource({ data: sampleResponse as AdmindoorContentResponse });
}

export const blogConfig = createBlogConfig({
  site: {
    name: "Demo Blog",
    url: "https://demo.example.com",
    logoUrl: "https://demo.example.com/logo.png",
    description: "Sample articles and SEO demos for the admindoor-blog package.",
    legalName: "Demo Blog Inc.",
    sameAs: [
      "https://twitter.com/demoblog",
      "https://www.linkedin.com/company/demoblog",
    ],
    logoWidth: 512,
    logoHeight: 512,
    twitterHandle: "@demoblog",
  },
  content: resolveContentSource(),
  listing: {
    eyebrow: "Demo Blog",
    title: "Insights & Updates",
    subtitle:
      "Category badges size to their label; long topics ellipsize on one line with the date kept on the right.",
    postsPerPage: 3,
    emptyMessage: "No articles available yet.",
  },
  search: {
    enabled: true,
    placeholder: "Search articles…",
    emptyResultsMessage: "No articles match your search.",
    fieldWeights: {
      title: 3,
      tags: 2,
      primaryTopic: 2,
      excerpt: 1,
    },
  },
  locale: "en-IN",
  postPage: {
    notFoundTitle: "Article not found",
    share: {
      platforms: ["whatsapp", "x", "linkedin", "email"],
      // Off by default; adds utm_source/medium/campaign/content to every share link.
      utm: { enabled: true },
    },
  },
});
