# admindoor-blog

[![npm](https://img.shields.io/npm/v/admindoor-blog)](https://www.npmjs.com/package/admindoor-blog)
[![CI](https://github.com/Radianz-Group/admindoor-blog/actions/workflows/ci.yml/badge.svg)](https://github.com/Radianz-Group/admindoor-blog/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](./LICENSE)

Full-stack SSG blog package for the Next.js App Router. Supply a config plus listing, post and OG image route files; the package handles data fetching, TipTap rendering, SEO metadata, JSON-LD, UI and static generation.

Built and maintained by [Radianzz](https://radianzz.com) as the blog setup kit for [Admindoor](https://admindoor.com), a content management platform. Admindoor is optional: the package ships an Admindoor adapter, but any source that implements `BlogContentSource` works (see [Content sources](#content-sources)).

Requires **Node ≥ 20** and **Next.js ≥ 16**.

Optional weighted listing search is documented in [docs/search.md](./docs/search.md).

**Using an AI coding agent?** The package ships an [agent skill](./skills/README.md) that installs or upgrades the blog in your repo: copy `node_modules/admindoor-blog/skills/admindoor-blog` into `.claude/skills/` (or your agent's equivalent) and ask it to add a blog.

## Install

```bash
pnpm add admindoor-blog
```

Peer dependencies (minimums match `package.json`):

| Peer                  | Required              | Notes               |
| --------------------- | --------------------- | ------------------- |
| `next`                | `>=16.0.0`            | App Router          |
| `react` / `react-dom` | `>=19.0.0`            | —                   |
| `lucide-react`        | `>=0.400.0`           | Icons in chrome UI  |
| `sharp`               | `>=0.35.5` (optional) | OG JPEG compression |

```bash
pnpm add next@^16 react react-dom lucide-react
# optional but recommended for OG images:
pnpm add sharp
```

## Quick start (~30 minutes)

### 1. Blog config

Create `src/lib/blog-config.ts`:

```ts
import { createBlogConfig } from "admindoor-blog";
import { createAdmindoorSource } from "admindoor-blog/adapters/admindoor";

export const blogConfig = createBlogConfig({
  site: {
    name: "Your Site",
    url: "https://www.yoursite.com",
    logoUrl: "https://www.yoursite.com/logo.png", // optional — defaults to `{site.url}/logo.png`
    description: "Latest articles from our team.", // optional — Organization / WebSite
    legalName: "Your Site Inc.", // optional
    sameAs: [
      // optional — social / profile URLs for Organization schema
      "https://twitter.com/yoursite",
      "https://www.linkedin.com/company/yoursite",
    ],
    logoWidth: 512, // optional — ImageObject dims
    logoHeight: 512,
    twitterHandle: "@yoursite", // optional — twitter:site
    // titleTemplate: "%s | Your Site", // optional — match your root layout's title template
  },
  content: createAdmindoorSource({
    projectId: process.env.NEXT_PUBLIC_ADMINDOOR_PROJECT_ID,
  }),
  listing: {
    eyebrow: "Blog",
    title: "Insights & Updates",
    subtitle: "Latest articles from our team.",
    postsPerPage: 12, // default 12
  },
  locale: "en-IN", // default en-IN; set to your site's language and region
  postPage: {
    notFoundTitle: "Article not found",
    // afterContent: <YourSiteCta />, // optional React slot
  },
  // validation: { onInvalidPost: "fail" }, // default "drop": leave invalid posts out and keep building
});
```

`next.config.ts` imports this file for redirects, so import `createBlogConfig` from the package root (`admindoor-blog`), not from `admindoor-blog/next`, which needs the Next.js runtime.

#### Content sources

The blog is a statically generated site first; Admindoor is one way to feed it. `content` takes any object with a `getPosts()` method that returns `BlogPost[]`.

**Admindoor, fetched by the package.** `createAdmindoorSource({ projectId })` (or `{ apiUrl }` for a full URL) fetches the blog API:

- **Once per `next build`.** Static generation runs in several worker processes; they share one payload through a lock file in `.next/cache/admindoor-blog`, so a build fetches the posts once however many pages it renders. Each build fetches fresh: a payload from an earlier build is never reused, even when the host restores `.next/cache`.
- **Every post.** Admindoor returns posts in pages; the package requests 100 at a time, Admindoor's maximum (lower it with `pageSize`), until there are no more.
- **Without making pages dynamic.** It uses Node's `https` module rather than Next.js's patched `fetch`, so route files don't need `dynamic = "force-static"` or `revalidate`, and nothing lands in Next.js's data cache.
- **With retries.** `429` and `5xx` responses and network errors are retried with backoff, honouring `Retry-After`. A failed fetch is never cached.
- **In development** (`next dev`) posts are fetched once when the dev server starts, and reused through hot reloads so they don't hit Admindoor's rate limit.

**When new posts show up.** Posts are read at build time, so a published or edited post appears after the next build: a redeploy on Vercel (with or without its build cache), or `next build` run locally. In development, restart `next dev`. Nothing refetches on a timer: a deployed site shows the posts from its last build.

| Option        | Default                      | What it does                                                |
| ------------- | ---------------------------- | ----------------------------------------------------------- |
| `projectId`   | —                            | Builds `https://app.admindoor.com/api/v1/{id}/content/blog` |
| `apiUrl`      | —                            | Full blog API URL; wins over `projectId`                    |
| `data`        | —                            | Your own payload; see below                                 |
| `pageSize`    | 100 (Admindoor's maximum)    | Posts per API request; every post is fetched                |
| `cacheDir`    | `.next/cache/admindoor-blog` | Where build and dev caches go                               |
| `maxAttempts` | 8                            | Attempts per fetch, counting the first                      |
| `timeoutMs`   | 60 seconds                   | Timeout per attempt                                         |

A missing project ID, a non-OK response or a payload without a `blogs` array fails the build with a clear message, rather than deploying an empty blog.

The publish date is `publishedAt`, or `createdAt` when `publishedAt` is missing or blank. An `updatedAt` at the same moment as the publish date isn't treated as a modification. The post header reads "Published on - 08 Jan 2025", followed by "Last updated - 22 Jan 2025" when `updatedAt` falls on a later day than the publish date, matching `dateModified` in the JSON-LD. Cards and search results show the publish date in full ("8 January 2025"). Both formats follow `locale`. Posts that can't be published are left out at build time, with a console message; see [Post validation](#post-validation) below.

**Admindoor, with your own data.** Pass `data` to skip fetching: a payload, or a function that returns one. The package only normalizes it. To change posts before the package sees them, fetch with the same once-per-build cache and edit the payload:

```ts
import {
  createAdmindoorSource,
  fetchAdmindoorBlogContent,
} from "admindoor-blog/adapters/admindoor";

content: createAdmindoorSource({
  data: async () => {
    const payload = await fetchAdmindoorBlogContent({ projectId });
    return { ...payload, blogs: payload.blogs?.filter((post) => post.urlSlug !== "draft") };
  },
}),
```

**Any other source.** Return `BlogPost[]` yourself:

```ts
content: {
  async getPosts() {
    return [/* BlogPost[] */];
  },
},
```

#### Post validation

Posts from every content source go through one validation layer at build time (`validatePosts`). A post is **left out**, and logged with `console.error`, when:

- its slug is empty, starts or ends with whitespace, is `.` or `..`, contains `/`, `\`, `?` or `#`, or is taken by a blog route (`p` with the default routes, and `search` when search is on);
- an earlier post already uses its slug (the first valid one is kept);
- it has no title or excerpt;
- its body is empty (no text and no media);
- its publish date is missing or isn't a date `Date` can parse.

The build carries on without those posts. Each message names the post and everything wrong with it:

```
[admindoor-blog] Left out post "My post" (slug "my-post"): its body is empty; its publish date "18/02/2025" isn't a valid date.
```

A post is **kept**, with a `console.warn`, when its slug isn't lowercase letters, digits and hyphens (its URL is percent-encoded), or when its `updatedAt` isn't a valid date (the `updatedAt` is ignored). Messages are printed once per `next build`, although Next.js loads posts in several worker processes: the first process to report a set of issues leaves a marker in `.next/cache/admindoor-blog`. On Node before 20.16, each process prints its own copy.

To fail the build instead of leaving posts out, set `validation.onInvalidPost` to `"fail"`. Each invalid post is still logged, as `Can't publish post …`, and then the build stops with one error listing them all. Posts kept with a warning never fail the build.

```ts
createBlogConfig({
  // ...
  validation: { onInvalidPost: "fail" }, // default "drop"
});
```

Use ISO 8601 dates (`2024-06-15T00:00:00.000Z`): the same string goes into Open Graph, JSON-LD and the sitemap.

### 2. Route files

| Route                | File                                                           | Factory                        |
| -------------------- | -------------------------------------------------------------- | ------------------------------ |
| `/blog`              | `src/app/blog/page.tsx`                                        | `createBlogIndexPage`          |
| `/blog/p/2`, `/p/3`… | `src/app/blog/p/[page]/page.tsx`                               | `createBlogListingPage`        |
| `/blog/{slug}`       | `src/app/blog/[slug]/page.tsx`                                 | `createBlogPostPage`           |
| OG / Twitter images  | `src/app/blog/[slug]/opengraph-image.tsx`, `twitter-image.tsx` | `createBlogPostOpengraphImage` |
| `/blog/search?q=…`   | `src/app/blog/search/page.tsx` (search only)                   | `createBlogSearchPage`         |

`/blog` is listing page 1, and pagination links page 1 to `/blog`. `/blog/p/1` also renders page 1, with its canonical URL set to `/blog`. It deliberately doesn't redirect yet: 1.x permanently redirected `/blog` to `/blog/p/1`, and browsers cache that redirect indefinitely; a redirect back would send returning visitors into a redirect loop that a redeploy can't fix. Don't add a `/blog/p/1` → `/blog` redirect yourself; a later release will add it once the cached redirects have aged out.

**Blog index** — `src/app/blog/page.tsx`:

```tsx
import { createBlogIndexPage } from "admindoor-blog/next";
import { blogConfig } from "@/lib/blog-config";

const indexPage = createBlogIndexPage(blogConfig);

export const generateMetadata = indexPage.generateMetadata;
export default indexPage.default;
```

**Listing pages** — `src/app/blog/p/[page]/page.tsx`:

```tsx
import { createBlogListingPage } from "admindoor-blog/next";
import { blogConfig } from "@/lib/blog-config";

const listingPage = createBlogListingPage(blogConfig);

export const dynamicParams = false;
export const generateStaticParams = listingPage.generateStaticParams;
export const generateMetadata = listingPage.generateMetadata;
export default listingPage.default;
```

**Post** — `src/app/blog/[slug]/page.tsx`:

```tsx
import { createBlogPostPage } from "admindoor-blog/next";
import { blogConfig } from "@/lib/blog-config";

const postPage = createBlogPostPage(blogConfig, { homeHref: "/" });

export const dynamicParams = false;
export const generateStaticParams = postPage.generateStaticParams;
export const generateMetadata = postPage.generateMetadata;
export default postPage.default;
```

**Post social image** — `src/app/blog/[slug]/opengraph-image.tsx`, and the same file again as `twitter-image.tsx`:

```tsx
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

// Image routes don't inherit params from page.tsx. Without these two lines the
// image is rendered on every request instead of once at build time.
export const dynamicParams = false;
export const generateStaticParams = createBlogPostPage(blogConfig).generateStaticParams;

export default createBlogPostOpengraphImage(blogConfig);
```

**Fonts for the generated card (optional).** A post without a cover image gets a generated card showing its title. By default `next/og` draws it in a built-in Latin font. For other scripts (Devanagari, Tamil, Arabic, CJK…) it downloads a Noto font from Google Fonts while rendering each card, and draws boxes if that download fails. To render offline, or in your own typeface, pass the fonts your titles need:

```tsx
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export default createBlogPostOpengraphImage(blogConfig, {
  // Loaded once, on the first card. Paths are relative to the project root.
  fonts: async () => [
    {
      name: "Noto Sans",
      data: await readFile(join(process.cwd(), "assets/fonts/NotoSans-Bold.ttf")),
      weight: 700,
      style: "normal",
    },
    {
      name: "Noto Sans Devanagari",
      data: await readFile(
        join(process.cwd(), "assets/fonts/NotoSansDevanagari-Bold.ttf"),
      ),
      weight: 700,
      style: "normal",
    },
  ],
});
```

Supplied fonts replace the built-in one, so include a font for every script your titles use, Latin included. Only TTF, OTF and WOFF work (not WOFF2). Read the files from disk as above rather than importing them, so they stay out of the route's bundle, which Next.js limits to 500 KB. Long titles are shortened, and drawn smaller, to fit the card.

**Search** (only with `search.enabled`) — `src/app/blog/search/page.tsx`; see [docs/search.md](./docs/search.md).

**Why `dynamicParams` is in your file.** Next.js reads route segment config (`dynamicParams`, `dynamic`, `revalidate`) from the source file, and only accepts literal values, so a factory can't provide it. `dynamicParams = false` makes a page or slug that wasn't built at build time return 404 instead of rendering on demand. You don't need `dynamic` or `revalidate`.

The OG image route serves the post cover as a 1200×630 JPEG, so WhatsApp and similar crawlers show it (large CDN PNGs are often dropped). Metadata always points `og:image` / `twitter:image` at this route, with a branded fallback when a post has no cover; Article JSON-LD `image` uses the same fallback. Install the optional peer `sharp` (0.35.5 or later) for compression.

### 3. Styles & site-level JSON-LD

In your root layout, import styles and inject Organization + WebSite schema:

```tsx
import "admindoor-blog/styles/blog.css";
import {
  buildOrganizationStructuredData,
  buildWebsiteStructuredData,
  serializeJsonLd,
} from "admindoor-blog/seo";
import { blogConfig } from "@/lib/blog-config";

const organizationSchema = buildOrganizationStructuredData(blogConfig);
const websiteSchema = buildWebsiteStructuredData(blogConfig);

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(organizationSchema) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteSchema) }}
        />
        {children}
      </body>
    </html>
  );
}
```

Post and listing pages already emit Article/BlogPosting, BreadcrumbList, FAQPage, and CollectionPage JSON-LD. Organization/`sameAs`/`description` come from `blogConfig.site`. If your site builds its own Organization or WebSite JSON-LD, give them the `@id`s from `getOrganizationSchemaId(siteUrl)` and `getWebsiteSchemaId(siteUrl)` (`admindoor-blog/seo`) so blog pages point at the same nodes.

FAQ answers are included in the static HTML (accordion content uses `forceMount`), so crawlers can read Q&A without client interaction. FAQPage JSON-LD is emitted when a post has FAQs.

Key takeaways appear in Article JSON-LD as `hasPart` entries typed `CreativeWork` (with `text`). Do **not** use `ItemList` for `hasPart` — Schema.org rejects it (fixed in v0.5.1).

`blog.css` ships:

- **Chrome tokens** on `:root` / `.blog-root` (`--blog-*` CSS variables)
- **Layout** — `.blog-page-width`
- **TipTap body** — `.blog-content` (not wired to chrome tokens)

Listing and post pages render with `class="blog-root"` and `data-blog-root` so host overrides can target the chrome tree.

**Tailwind v4:** add a `@source` entry in your global CSS so utilities used inside `admindoor-blog` are generated. Published installs ship `dist` + `src/styles` only — **`dist` is the required scan path**; include `src` only when linking the package from this monorepo:

```css
@import "tailwindcss";
@source "../node_modules/admindoor-blog/dist";
/* monorepo / workspace link only: */
@source "../node_modules/admindoor-blog/src";
```

See [Theming & UI customization](#theming--ui-customization) for branding.

### 4. Redirects & build timeout

In `next.config.ts`:

```ts
import { getBlogRedirects } from "admindoor-blog/next/redirects";
import { blogConfig } from "./src/lib/blog-config";

export default {
  // Raise if `next build` fails with static generation timeouts.
  // Default is 60s; OG cover fetch + sharp per post can exceed that on larger blogs.
  staticPageGenerationTimeout: 180,
  async redirects() {
    return getBlogRedirects(blogConfig);
  },
};
```

`getBlogRedirects` returns, with search on, `/blog?q=…` → `/blog/search?q=…` (308), for links to the search URL used before 2.0. The query string is kept. With search off it returns no rules. There is no `/blog/p/1` → `/blog` rule yet (see [Route files](#2-route-files)).

It only reads `routes` and `search`, so you can pass those alone (`getBlogRedirects({ routes, search })`) if importing the whole config into `next.config.ts` is awkward.

**Build tip:** Static generation runs every listing/post page plus `opengraph-image` (and `twitter-image`) per slug. If the build errors with a message that static generation took longer than 60 seconds, set `staticPageGenerationTimeout` higher as above (e.g. `180` or `300`).

### 5. Images

Add the hosts your post covers, content images and author photos come from to `next.config.ts`. Admindoor serves them from these three:

```ts
images: {
  remotePatterns: [
    { protocol: "https", hostname: "admindoor.s3.ap-south-1.amazonaws.com" },
    { protocol: "https", hostname: "g59oskx6bzx6w2dy.public.blob.vercel-storage.com" },
    // Author photos from Google accounts
    { protocol: "https", hostname: "lh3.googleusercontent.com" },
  ],
},
```

Post content keeps only `https://` image URLs. Links may be `https://`, `mailto:`, `tel:` or relative (`/page`, `#section`); `http://` and protocol-relative (`//host`) links lose their `href`.

### 6. Sitemap & robots

```ts
// src/app/sitemap.ts
import { createBlogDataLayer } from "admindoor-blog";
import { generateBlogSitemapEntries } from "admindoor-blog/seo";
import { blogConfig } from "@/lib/blog-config";

export const dynamic = "force-static"; // required with output: "export"

export default async function sitemap() {
  const { getAllPosts } = createBlogDataLayer(blogConfig);
  const posts = await getAllPosts();
  return generateBlogSitemapEntries(blogConfig, posts).map((entry) => ({
    url: entry.url,
    ...(entry.lastModified ? { lastModified: entry.lastModified } : {}),
  }));
}
```

```ts
// src/app/robots.ts
import type { MetadataRoute } from "next";

export const dynamic = "force-static"; // required with output: "export"

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: "https://www.yoursite.com/sitemap.xml",
  };
}
```

### 7. Security headers

The package doesn't set response headers; your site does. A baseline for `next.config.ts`:

```ts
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

export default {
  poweredByHeader: false, // drops X-Powered-By: Next.js
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};
```

This doesn't restrict scripts. A `script-src` policy depends on what else your site loads (analytics, tag managers) and needs nonces for Next.js's inline scripts, so write one for your site. With `output: "export"`, set these headers on your host instead (for example `vercel.json`).

### 8. Static export and Cache Components

**`output: "export"`.** The blog works as a fully static site. Differences:

- Next.js doesn't run `redirects()` or `headers()`. Put the redirects in your host config. For Vercel (`vercel.json`), with search on:

  ```json
  {
    "redirects": [
      {
        "source": "/blog",
        "has": [{ "type": "query", "key": "q" }],
        "destination": "/blog/search",
        "permanent": true
      }
    ]
  }
  ```

  Delete any `/blog` → `/blog/p/1` rule left from 1.x, and don't add a `/blog/p/1` → `/blog` rule yet.

- `sitemap.ts` and `robots.ts` need `export const dynamic = "force-static"`.
- Set `images: { unoptimized: true }`, as with any exported Next.js site.

**`cacheComponents: true`.** Not supported out of the box yet. Sites using it today wrap `getPosts` in a `'use cache'` function, return a placeholder param when there are no posts (Cache Components rejects an empty `generateStaticParams`), and don't cache `generateMetadata`. Proper support is planned.

## Upgrading to 2.0

2.0 moves the blog index to `/blog`, makes the Admindoor adapter something you import, and removes the need for `dynamic`/`revalidate` in route files. Steps:

1. **Config.** Replace `content: { type: "admindoor", apiUrl }` with `content: createAdmindoorSource({ projectId })` (or `{ apiUrl }`) from `admindoor-blog/adapters/admindoor`. If you fetched posts yourself to get once-per-build caching, you can delete that code; to keep your own fetching or edits, pass the result as `createAdmindoorSource({ data })`.
2. **Routes.**
   - `src/app/blog/page.tsx` was the search page; it's now the blog index (`createBlogIndexPage`).
   - Move the search page to `src/app/blog/search/page.tsx`.
   - Keep `src/app/blog/p/[page]/page.tsx`. `/blog/p/1` keeps rendering page 1, with `/blog` as its canonical URL.
3. **Route segment config.** Remove `dynamic = "force-static"` and `revalidate = false` from blog routes, and the `.next/cache` clean-up from your build script, if you added them for the package. Add `export const dynamicParams = false` to the listing, post and image routes, and `generateStaticParams` to the image routes (see [Route files](#2-route-files)).
4. **Redirects.** Keep `getBlogRedirects` in `next.config.ts`; it no longer sends `/blog` to `/blog/p/1`, and with search on it sends old `/blog?q=` links to `/blog/search`. With `output: "export"`, delete the old `/blog` → `/blog/p/1` rule from `vercel.json` and add the search rule (see above). Don't redirect `/blog/p/1` to `/blog` yet: browsers that cached 1.x's permanent `/blog` → `/blog/p/1` redirect would loop.
5. **Your own links.** Links to `/blog/p/1` should point at `/blog`, and links to `/blog?q=` at `/blog/search?q=`. `getListingPageUrl(config, 1)` and `getBlogSearchUrl` already return the new URLs.
6. **Components, if you render them directly.** `BlogSearchInput` and `BlogSearchExperience` take `searchPath` instead of `basePath`. `BlogPagination` takes `firstPageHref` for page 1 (default `/blog`, or `{basePath}/1` with a custom `basePath`).

See [CHANGELOG.md](./CHANGELOG.md) for everything else in 2.0.

## Package exports

| Import                              | Contents                                                                                                                           |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `admindoor-blog`                    | Types, `createBlogConfig`, `createBlogDataLayer`, pagination and slug helpers                                                      |
| `admindoor-blog/next`               | `createBlogConfig`, route factories (`createBlogIndexPage`, `createBlogListingPage`, …), redirects, path helpers, OG image factory |
| `admindoor-blog/next/redirects`     | `getBlogRedirects` only                                                                                                            |
| `admindoor-blog/components`         | All React UI (optional — factories include pages)                                                                                  |
| `admindoor-blog/seo`                | Metadata, JSON-LD, `generateBlogSitemapEntries`                                                                                    |
| `admindoor-blog/adapters/admindoor` | `createAdmindoorSource`, `fetchAdmindoorBlogContent`, `normalizeAdmindoorResponse`, `normalizeAdmindoorPost`, types (server only)  |
| `admindoor-blog/styles/blog.css`    | Chrome tokens, page width, TipTap `.blog-content`                                                                                  |

## Environment variables

The package reads none. Pass values in through the config; for Admindoor, the convention is `NEXT_PUBLIC_ADMINDOOR_PROJECT_ID` with `createAdmindoorSource({ projectId: process.env.NEXT_PUBLIC_ADMINDOOR_PROJECT_ID })`. The project ID isn't a secret.

## Customization

Content and routing (not visual theme — see [Theming](#theming--ui-customization)):

- **Site / Organization** — `blogConfig.site` (`name`, `url`, `logoUrl` → defaults to `{site.url}/logo.png`, `description`, `legalName`, `sameAs`, `logoWidth`/`logoHeight`, `twitterHandle`, `titleTemplate`). `titleTemplate` sets the `<title>` format for blog pages: `%s` is the page title, and the default is `"%s - {site.name}"`. Blog titles are absolute, so your root layout's title template isn't applied on top of them. Set `titleTemplate` to match it instead, for example `"%s | Your Site"`.
- **Listing copy** — `blogConfig.listing` (`title`, `subtitle`, `eyebrow`, `emptyMessage`)
- **Post CTA** — `blogConfig.postPage.afterContent` (React node rendered after related posts)
- **Share button** — `blogConfig.postPage.share` (`enabled`, `platforms`, `getUrl`). The shared URL defaults to `site.url` + post path; `getUrl: (post, defaultUrl) => string` overrides it (e.g. `` `${defaultUrl}?utm_source=share` ``). An empty result falls back to the default.
- **Share link UTM tags** — off by default. Set `postPage.share.utm: { enabled: true }` and every share link gets `utm_source` (the platform; `copy_link` / `native_share` for the copy field and native sheet), `utm_medium` (`social`, `email` for email), `utm_campaign` (`blog_share`) and `utm_content` (post slug). Tune with `medium`, `campaign`, `term`, `content` (string or `(post) => string`), `sources` and `mediums` (per-channel overrides). Existing `utm_*` params on the URL are never overwritten.
- **Routes** — `blogConfig.routes`: `basePath` (default `/blog`; the blog index and post prefix), `listingPath` (default `/blog/p`; pages 2 and up) and `searchPath` (default `{basePath}/search`; with search on, it can't be the same as `basePath`)
- **Invalid posts** — `blogConfig.validation.onInvalidPost`: `"drop"` (default) leaves posts that fail [validation](#post-validation) out and keeps building; `"fail"` fails the build. Both log each post once per build.
- **Locale** — `blogConfig.locale`, a BCP 47 tag such as `en-US` (default `en-IN`). It sets the format of post dates, the Article JSON-LD `inLanguage`, and `og:locale` (written as `en_US`, as Open Graph requires). Set it to your site's language and region. The package doesn't read it from Admindoor, whose blog API sends no locale.

Do **not** put colors or class maps in `createBlogConfig`. Use CSS tokens and/or the `ui` prop below.

## Theming & UI customization

This section is enough for a host app (or another AI agent) to brand the blog without reading package source.

### Chrome vs TipTap

| Layer           | What                                                                                                                                | How to customize                                                               |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **Chrome**      | Listing/post shells, cards, headers, pagination, breadcrumbs, TLDR, takeaways, FAQs, author, related posts, badge/button primitives | CSS tokens + `ui` / `classNames` / slots                                       |
| **TipTap body** | Sanitized CMS HTML in `BlogPostContent` (`.blog-content`)                                                                           | **Not** themed by tokens/`ui`. Override `.blog-content` rules in host CSS only |

Chrome components: `BlogListingPage`, `BlogPostPage`, `BlogArticleGrid`, `BlogArticleCard`, `BlogPagination`, `BlogSectionHeader`, `BlogPostBreadcrumbs`, `BlogPostTldr`, `BlogKeyTakeaways`, `BlogPostFaqs`, `BlogAuthorSection`, `BlogRelatedPosts`, plus primitives (`BlogCard*`, `BlogBadge`, `BlogButton`, `BlogSection`).

### Parent / host CSS caveats

Package chrome uses unprefixed Tailwind utilities and shared cascade (no Shadow DOM, no Tailwind prefix). Host rules for `a`, `h1`–`h3`, `p`, `img` can affect the blog.

**Mitigations:**

1. Prefer `--blog-*` tokens and `ui.classNames` over broad element selectors.
2. Scope host overrides to `[data-blog-root]` / `.blog-root`.
3. Leave `.blog-content` alone unless you intend to restyle TipTap.
4. Keep the Tailwind `@source` entries so package utilities are generated.
5. Prefer scoped host overrides on `[data-blog-root]` over fighting package CSS; `blog.css` is unlayered so page width and TipTap styles beat Tailwind Preflight.

### Design tokens

Defaults live in `blog.css` on `:root` and `.blog-root`. Override on `.blog-root` (or `:root`) in the host app:

| Variable                 | Default                  | Affects                                 |
| ------------------------ | ------------------------ | --------------------------------------- |
| `--blog-accent`          | `rgb(3 105 161)`         | Links, card title hover, accent accents |
| `--blog-accent-muted`    | `rgb(240 249 255)`       | Secondary badge background              |
| `--blog-accent-fg`       | `rgb(7 89 133)`          | Secondary badge text                    |
| `--blog-surface`         | `rgb(255 255 255)`       | Cards, post page background, panels     |
| `--blog-surface-muted`   | `rgb(248 250 252)`       | Muted panels, placeholders              |
| `--blog-page-bg`         | `rgb(248 250 252 / 0.8)` | Listing page / related posts background |
| `--blog-border`          | `rgb(226 232 240 / 0.8)` | Borders, rings                          |
| `--blog-radius`          | `0.75rem`                | Cards                                   |
| `--blog-radius-md`       | `0.375rem`               | Badges, buttons, small panels           |
| `--blog-fg`              | `rgb(15 23 42)`          | Primary text / headings                 |
| `--blog-muted-fg`        | `rgb(100 116 139)`       | Eyebrows, dates, separators             |
| `--blog-subtle-fg`       | `rgb(71 85 105)`         | Body/secondary text                     |
| `--blog-focus-ring`      | `rgb(148 163 184)`       | Focus rings                             |
| `--blog-button-bg`       | `rgb(15 23 42)`          | Primary button background               |
| `--blog-button-bg-hover` | `rgb(30 41 59)`          | Primary button hover                    |
| `--blog-button-fg`       | `rgb(255 255 255)`       | Primary button text                     |

```css
/* e.g. src/app/globals.css — after importing blog.css */
.blog-root {
  --blog-accent: #e85d3a;
  --blog-accent-muted: #fde8e0;
  --blog-accent-fg: #c2410c;
  --blog-radius: 1rem;
}
```

### `ui` prop API

Pass `ui` into page components or route factories. Factories forward it:

```ts
createBlogListingPage(blogConfig, { ui: listingUi });
createBlogPostPage(blogConfig, { homeHref: "/", ui: postUi });
```

Or compose pages directly:

```tsx
import { BlogListingPage, BlogPostPage } from "admindoor-blog/components";
```

#### `BlogListingUi`

```ts
import type { BlogListingUi } from "admindoor-blog/components";

const listingUi: BlogListingUi = {
  classNames: {
    root?: string;
    header?: { root?, eyebrow?, title?, subtitle? };
    card?: { root?, card?, image?, badge?, meta?, title?, description?, footer?, cta? };
    pagination?: { root?, list?, link?, current?, disabled?, ellipsis? };
    empty?: string;
    grid?: { root?, list?, header?, card? };
  },
  renderCard?: (article) => ReactNode, // full card replace
  cardFooter?: ReactNode,              // replace author block on every card
  ctaLabel?: string,                   // default "Read more"
};
```

#### `BlogPostUi`

```ts
import type { BlogPostUi } from "admindoor-blog/components";

const postUi: BlogPostUi = {
  classNames: {
    root?, title?, meta?, cover?, dates?, date?, updatedDate?,
    breadcrumbs?: { root?, list?, item?, separator?, current? },
    tldr?: { root?, title?, body? },
    takeaways?: { root?, title?, box?, item?, bullet? },
    faqs?: { root?, title?, box?, item?, trigger?, content? },
    author?: { root?, label?, name?, about?, avatar? },
    related?: { root?, list?, header?, card? },
    card?: { /* same keys as listing card; applied to related posts */ },
  },
  renderCard?, cardFooter?, ctaLabel?,
  publishedLabel?: string,             // default "Published on"
  updatedLabel?: string,               // default "Last updated"
};
```

Structural slots (`footer` / `cardFooter`, `ctaLabel`, `renderCard`) change markup; `classNames` only merge Tailwind classes via `cn` / `tailwind-merge`.

### Host recipes

#### Recipe A — tokens only

1. Import `blog.css` in the root layout (already required).
2. In `globals.css`, set `.blog-root { --blog-accent: …; … }`.
3. No React changes. Listing/post pages already mount `.blog-root`.

#### Recipe B — branded cards

`src/lib/blog-ui.tsx`:

```tsx
import type { BlogListingUi, BlogPostUi } from "admindoor-blog/components";

const brandFooter = (
  <div className="flex items-center gap-2">
    <span className="flex size-6 items-center justify-center rounded bg-[#e85d3a] text-xs font-bold text-white">
      A
    </span>
    <span className="text-sm font-medium text-(--blog-fg)">Acme</span>
  </div>
);

const cardClassNames = {
  badge: "rounded-full bg-[#fde8e0] text-[#c2410c] border-transparent",
  cta: "rounded-full",
};

export const listingUi: BlogListingUi = {
  cardFooter: brandFooter,
  ctaLabel: "Read more",
  classNames: { card: cardClassNames },
};

export const postUi: BlogPostUi = {
  cardFooter: brandFooter,
  ctaLabel: "Read more",
  classNames: { card: cardClassNames },
};
```

Wire factories:

```tsx
// src/app/blog/p/[page]/page.tsx
import { createBlogListingPage } from "admindoor-blog/next";
import { blogConfig } from "@/lib/blog-config";
import { listingUi } from "@/lib/blog-ui";

const listingPage = createBlogListingPage(blogConfig, { ui: listingUi });
// …export generateStaticParams, generateMetadata, default
```

```tsx
// src/app/blog/[slug]/page.tsx
import { createBlogPostPage } from "admindoor-blog/next";
import { blogConfig } from "@/lib/blog-config";
import { postUi } from "@/lib/blog-ui";

const postPage = createBlogPostPage(blogConfig, { homeHref: "/", ui: postUi });
```

#### Recipe C — full chrome classNames

```ts
const listingUi: BlogListingUi = {
  classNames: {
    root: "bg-white",
    header: { title: "font-bold tracking-tight", eyebrow: "text-[#e85d3a]" },
    pagination: { current: "bg-[#e85d3a] border-[#e85d3a]" },
    card: { title: "text-lg", description: "line-clamp-2" },
  },
};

const postUi: BlogPostUi = {
  classNames: {
    title: "font-bold",
    breadcrumbs: { item: "text-[#e85d3a]" },
    tldr: { root: "border-[#e85d3a]/30 bg-[#fde8e0]/40" },
    takeaways: { bullet: "bg-[#e85d3a]" },
    faqs: { trigger: "font-medium" },
  },
};
```

#### Recipe D — replace the card entirely

```tsx
import {
  BlogArticleCard,
  type BlogArticleCardData,
  type BlogListingUi,
} from "admindoor-blog/components";

export const listingUi: BlogListingUi = {
  renderCard: (article: BlogArticleCardData) => (
    <BlogArticleCard
      {...article}
      footer={<YourBrandMark />}
      classNames={{ cta: "rounded-full bg-[#fde8e0]" }}
    />
  ),
};
```

`article.date` is the formatted date ("15 June 2024") and `article.dateTime` the same date in ISO 8601 form; a custom card should render `<time dateTime={article.dateTime}>{article.date}</time>`.

Or build a fully custom card from exported primitives (`BlogCard`, `BlogBadge`, `BlogButton`, …).

### `data-slot` escape hatch

Stable attributes for host CSS when `classNames` is not enough:

| `data-slot`                                                                                                 | Element        |
| ----------------------------------------------------------------------------------------------------------- | -------------- |
| `blog-article-card`                                                                                         | Card link root |
| `blog-card`                                                                                                 | Card surface   |
| `blog-card-header` / `blog-card-title` / `blog-card-description` / `blog-card-content` / `blog-card-footer` | Card parts     |
| `blog-badge` / `blog-button`                                                                                | Primitives     |
| `blog-section-header` / `blog-section-eyebrow` / `blog-section-title` / `blog-section-subtitle`             | Section header |
| `blog-article-grid`                                                                                         | Grid list      |
| `blog-pagination`                                                                                           | Pagination nav |
| `blog-breadcrumbs`                                                                                          | Breadcrumbs    |
| `blog-tldr` / `blog-key-takeaways` / `blog-faqs` / `blog-author`                                            | Post sections  |

Also: `data-blog-root` on listing/post `<main>`.

```css
[data-blog-root] [data-slot="blog-badge"] {
  border-radius: 9999px;
}
```

### Do / don’t (for integrating agents)

#### Do

- Install the latest `admindoor-blog` on Next.js ≥ 16 / Node ≥ 20
- Set `--blog-*` tokens on `.blog-root`
- Pass `ui` to `createBlogIndexPage` / `createBlogListingPage` / `createBlogPostPage` (or page components)
- Import UI from `admindoor-blog/components`
- Scope host CSS to `[data-blog-root]`
- Follow every step of the [Quick start](#quick-start-30-minutes), including sitemap, robots and security headers

#### Don’t

- Fork package components into the host app
- Put theme/colors in `createBlogConfig`
- Expect chrome tokens to restyle TipTap (`.blog-content`)
- Expect Shadow DOM / full style isolation
- Use broad `a { … }` / `h1 { … }` under the blog tree without scoping
- Skip `opengraph-image.tsx` if you care about WhatsApp / social embeds

## Example app

A working integration lives in `examples/minimal-next-app`:

```bash
pnpm install
pnpm build
pnpm --filter minimal-next-app dev
```

Open [http://localhost:3000/blog](http://localhost:3000/blog).

It shows every route file from the quick start, plus `robots.ts`, a sitemap, the security headers above and `getBlogRedirects`. By default it passes bundled JSON to `createAdmindoorSource({ data })`, so `next build` works without network access. To build against a real Admindoor project, set `NEXT_PUBLIC_ADMINDOOR_PROJECT_ID`:

```bash
NEXT_PUBLIC_ADMINDOOR_PROJECT_ID=your_project_id pnpm --filter minimal-next-app build
```

The build log shows one `[admindoor-blog] Fetched …` line, however many workers render pages.

## Development

```bash
pnpm install
pnpm dev          # watch package build
pnpm test
pnpm build:example # package + example production build
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) for the full workflow and release process.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md) for setup and guidelines, and [SECURITY.md](./SECURITY.md) to report a vulnerability.

## About

### Admindoor

[Admindoor](https://admindoor.com) is a content management platform for websites. Teams use it to write and publish blog posts and to manage site-wide settings such as tracking scripts (Google Analytics, Google Tag Manager, ad pixels). Content is delivered as JSON over HTTPS, so static and server-rendered sites can pull it in at build or request time. `admindoor-blog` is a Next.js integration for Admindoor blog content.

### Radianzz

[Radianzz](https://radianzz.com) is a technology solutions and product company based in Delhi NCR, India, with a presence in New York, Hong Kong and London. Its multidisciplinary team works across strategy, design, technology, commerce and marketing for startups, mid-market organisations and enterprises.

Its services include:

- **Commerce:** Shopify and Shopify Plus, BigCommerce, Adobe Commerce (Magento), WordPress and WooCommerce, headless and custom commerce, and store migration and support
- **UI/UX and product design**
- **Web and mobile engineering:** custom web applications, mobile apps, APIs and headless systems
- **Cloud and architecture**
- **AI and automation**
- **Marketing:** performance marketing, enterprise SEO, lifecycle and email marketing, and content strategy

Radianzz maintains `admindoor-blog` as an open-source package under the Apache 2.0 license.

## License

[Apache License 2.0](./LICENSE). Copyright 2026 Radianz Technovations Pvt Ltd. See [NOTICE](./NOTICE).
