import type { MetadataRoute } from "next";

import { blogConfig } from "@/lib/blog-config";

// Required with `output: "export"`; harmless otherwise.
export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = blogConfig.site.url.replace(/\/+$/, "");

  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/"] },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
