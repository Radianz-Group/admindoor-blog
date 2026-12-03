import type { NextConfig } from "next";
import { getBlogRedirects } from "admindoor-blog/next/redirects";

import { blogConfig } from "./src/lib/blog-config";

/**
 * Baseline security headers. They don't restrict scripts: a `script-src`
 * policy depends on what else the site loads (analytics, tag managers) and
 * needs nonces for Next.js inline scripts, so add one per site.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  {
    key: "Content-Security-Policy",
    value:
      "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  transpilePackages: ["admindoor-blog"],
  poweredByHeader: false,
  // OG cover fetch + sharp per post can exceed the default 60s on larger blogs.
  staticPageGenerationTimeout: 180,
  images: {
    remotePatterns: [
      // Sample data.
      { protocol: "https", hostname: "images.unsplash.com" },
      // Where Admindoor serves blog covers, content images and author photos.
      { protocol: "https", hostname: "admindoor.s3.ap-south-1.amazonaws.com" },
      {
        protocol: "https",
        hostname: "g59oskx6bzx6w2dy.public.blob.vercel-storage.com",
      },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
    ],
  },
  async redirects() {
    return getBlogRedirects(blogConfig);
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
