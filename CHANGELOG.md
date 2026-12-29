# Changelog

All notable changes to `admindoor-blog` are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [2.1.0] - 2026-12-29

### Changed

- **The Admindoor source uses Admindoor's new API URL.** `createAdmindoorSource({ projectId })` now fetches `https://app.admindoor.com/api/v1/{projectId}/content/blog` instead of `https://www.admindoor.com/api/v1/{projectId}/content`. Sites that pass `projectId` need no code change. Sites that pass a full `apiUrl` should update it.

### Fixed

- **Blogs with more posts than Admindoor returns in one response no longer lose their older posts.** The Admindoor source, and `fetchAdmindoorBlogContent`, now request pages of 100 posts, Admindoor's maximum, until `hasMore` is false; the new `pageSize` option lowers that. Before this, only the first page was read. `limit` and `page` query parameters are set on `apiUrl` too, replacing any it already has, and a server that reports more posts but keeps returning the same ones fails the build. A post repeated on the next page, because another was published between the two requests, is kept once. A full page without `hasMore` logs a warning that posts may be missing.

## [2.0.0] - 2026-12-04

The README's [Upgrading to 2.0](./README.md#upgrading-to-20) section lists the migration steps.

### Breaking

- **The blog index moved to `/blog`.** `/blog` is now listing page 1 (`createBlogIndexPage`, in `app/blog/page.tsx`). `/blog/p/1` still renders page 1, with its canonical URL set to `/blog`; it does not redirect, because 1.x permanently redirected `/blog` to `/blog/p/1`, and browsers cache that redirect indefinitely; a redirect back would send returning visitors into a redirect loop that a redeploy can't fix. A later release adds the `/blog/p/1` → `/blog` redirect once those cached redirects have aged out. Canonical URLs, breadcrumbs, the `Blog` JSON-LD, pagination and the sitemap all use `/blog`. Before this, the blog's main URL was `/blog/p/1`, and `/blog` itself relied on a redirect that `output: "export"` sites can't run. Pages 2 and up stay at `/blog/p/{page}`.
- **Search moved to `/blog/search`.** `createBlogSearchPage` now belongs in `app/blog/search/page.tsx`. Set `routes.searchPath` to move it. With search on, `getBlogRedirects` sends old `/blog?q=…` links to `/blog/search?q=…`.
- **`getBlogRedirects` returns new rules:** with search on, `/blog?q=…` → `/blog/search?q=…`; otherwise none. The old `/blog` → `/blog/p/1` rule is gone. Sites using `output: "export"` must delete that rule from their host config (for example `vercel.json`), and must not add a `/blog/p/1` → `/blog` rule of their own yet.
- **The `content: { type: "admindoor", apiUrl }` shorthand was removed.** Use `content: createAdmindoorSource({ projectId })` (or `{ apiUrl }`) from `admindoor-blog/adapters/admindoor`. The core package no longer depends on the Admindoor adapter, so the root `admindoor-blog` entry stays safe to import from client components. Passing the old shorthand fails with a message that says what to use instead.
- **The Admindoor source fails instead of returning an empty blog.** A missing project ID or URL, or a payload without a `blogs` array, now fails the build. Before this, an empty `apiUrl` or a malformed response silently produced an empty blog.
- **Listing page params must be canonical.** `/blog/p/02`, `/blog/p/2.0` and `/blog/p/+2` now return 404 instead of duplicating `/blog/p/2`. `parsePageNumber` accepts only `^[1-9]\d*$`.
- **Every post goes through one validation layer** (`validatePosts`), whatever the content source. A post is left out, with a `console.error` naming it and everything wrong with it, when its slug is empty, contains `/`, `\`, `?` or `#`, is taken by a blog route (`p`, and `search` when search is on) or repeats an earlier post's slug, when it has no title or excerpt, when its body is empty, or when its publish date is missing or isn't a valid date. The build carries on without it; set `validation: { onInvalidPost: "fail" }` to fail the build instead. The messages are printed once per `next build`, not once per build worker. Before this, the Admindoor adapter dropped posts missing a field without a message, posts with an empty body were published blank, and a post with an unparseable date crashed the build with `RangeError: Invalid time value`. Slugs that aren't lowercase-and-hyphens are kept with a warning, and post URLs now percent-encode slugs.
- **Component props:** `BlogSearchInput` and `BlogSearchExperience` take `searchPath` instead of `basePath`.
- `normalizeAdmindoorPost` always returns a `BlogPost` (missing text fields become `""`) and no longer returns `null`; the validation layer decides what is published.

### Fixed

- Article card dates now set `<time dateTime>` to the ISO 8601 date instead of the formatted label ("15 June 2024"), which wasn't a valid machine-readable date. The post page date is now a `<time>` element too. Custom cards get the ISO date as `dateTime` on `BlogArticleCardData`.
- An `updatedAt` that isn't a valid date is ignored with a build warning instead of going into Open Graph, JSON-LD and the sitemap. An `updatedAt` at the same moment as the publish date, written differently (`…T00:00:00Z` and `…T00:00:00.000Z`), is no longer reported as a modification.
- Links in post content now keep exactly the `target` and `rel` the CMS sent. Before this, every link was given `target="_blank" rel="noopener noreferrer nofollow"`, whatever Admindoor sent. That made links to your own pages `nofollow`, so they counted for nothing in search.
- TipTap no longer adds its default `target="_blank"` and `rel="noopener noreferrer nofollow"` to links that don't set them. A link without `target` or `rel` in the CMS is rendered without them.
- Inline code, code blocks, strikethrough and horizontal rules from the CMS are no longer removed from post content, and numbered lists keep their `start` number. The sanitizer was dropping `<code>`, `<pre>`, `<s>`, `<hr>` and `<ol start>`.
- Blog page titles no longer show the site name twice when the site's root layout sets a title template (for example `%s | Site`). Every blog `<title>` is now returned as `{ absolute }`, so the root template isn't applied on top. Sites without a root template get the same titles as before.
- A failed content load is no longer cached by the data layer. The next call tries again instead of failing until the server restarts.
- `og:locale` is now in the Open Graph `language_TERRITORY` form (`en_IN`) instead of the BCP 47 form (`en-IN`). A script subtag is left out, so `zh-Hant-TW` becomes `zh_TW`. JSON-LD `inLanguage` is unchanged.
- Underlined text in post content is no longer stripped (`<u>`, TipTap's `underline` mark).
- `mailto:` and `tel:` links in post content keep their `href`. Before this, only `https:` links did, and the rest rendered as unclickable text. Plain `http:` links still lose their `href`.
- Long post titles no longer overflow the generated OG card (posts without a cover image). Titles over 140 characters are shortened at a word boundary, and longer titles are drawn smaller.
- An absolute `homeHref` (for example `https://www.example.com`) no longer produces a malformed breadcrumb URL in the post JSON-LD.

### Added

- Root exports `parsePostDate`, `isValidPostDate` and `toDateTimeAttribute`.
- **Post pages show when a post was updated.** The post header reads "Published on - 08 Jan 2025", followed by "Last updated - 22 Jan 2025" when `updatedAt` falls on a later day than the publish date, so the visible date matches `dateModified` in the JSON-LD. This changes every post header: the publish date was unlabelled and written in full ("8 January 2025"). Cards and search results keep the full date. `ui.publishedLabel` and `ui.updatedLabel` change the labels (defaults `"Published on"` and `"Last updated"`), and `ui.classNames.dates`, `date` and `updatedDate` style the line and each date. `formatPostDate(date, locale, "short")` gives the short form, and the root export `getDisplayUpdatedDate` applies the same rule for custom layouts.
- `createBlogPostOpengraphImage(config, { fonts })`: optional fonts for the generated OG card, as an array or a function that loads them. Without them, `next/og` downloads Noto fonts from Google Fonts for non-Latin titles while rendering. Exported types: `BlogOgImageFont`, `CreateBlogPostOpengraphImageOptions`.

- **The Admindoor adapter fetches once per build.** `createAdmindoorSource({ projectId })` makes one request per `next build`, however many static-generation workers render pages, through a lock file in `.next/cache/admindoor-blog`. Each build fetches fresh, even when the host restores `.next/cache`. It retries `429`, `5xx` and network errors with backoff (honouring `Retry-After`), never caches a failure, and fetches once per `next dev` start. New or edited posts appear on the next build (a redeploy, or `next build` locally) or `next dev` restart. Sites no longer need their own fetch-once cache or a `build` script that clears `.next/cache`.
- **No `dynamic` or `revalidate` needed in route files.** The adapter fetches with Node's `https` module rather than Next.js's patched `fetch`, so fetching posts no longer makes pages dynamic or writes to Next.js's data cache. Route files only need a literal `export const dynamicParams = false`; Next.js doesn't accept segment config from a factory.
- **Bring your own data:** `createAdmindoorSource({ data })` takes a payload, or a function returning one, and only normalizes it. `fetchAdmindoorBlogContent` returns the raw payload with the same once-per-build cache, for sites that change posts before the package sees them. Also exported: `normalizeAdmindoorResponse`, `fetchAdmindoorJsonOnce`, `getAdmindoorBlogApiUrl` and `ADMINDOOR_ORIGIN`.
- `createBlogIndexPage` route factory for the blog index.
- `routes.searchPath` (default `{basePath}/search`), `getBlogSearchPath`, and `getReservedPostSlugs`. With search on, `createBlogConfig` rejects a `searchPath` equal to `basePath`, and `getBlogRedirects` adds no rule for it, since that rule would redirect to itself.
- `getBlogRedirects` and the path helpers accept just the `routes` (and `search`) settings, so `next.config` doesn't have to import the whole blog config.
- `BlogPagination` takes `firstPageHref`, the URL of page 1. Without it, page 1 is `/blog` with the default `basePath`, or `{basePath}/1` with a custom one.
- `validation.onInvalidPost` (`"drop"` or `"fail"`, default `"drop"`) chooses whether posts that fail validation are left out or fail the build.
- Post validation helpers: `validatePosts`, `formatPostIssue`, `reportPostIssues`, `assertAllPostsPublishable`, `CLEAN_SLUG_PATTERN` and the `PostIssue` and `InvalidPostAction` types.
- The README covers static export, Cache Components, security headers, robots, and the image hosts Admindoor serves from. The example app now has all route files, static OG images, `robots.ts`, security headers and `poweredByHeader: false`.
- `site.titleTemplate` sets the `<title>` format for blog pages. `%s` is the page title, and the default is `"%s - {site.name}"`. Use it to match the separator the rest of your site uses, for example `"%s | Your Site"`.

### Security

- Upgraded runtime dependencies with known vulnerabilities: `sanitize-html` to 2.18.2 (XSS bypasses), `@tiptap/*` to 3.35.1 (`__proto__` attribute injection and ReDoS) and `zod` to 4. `happy-dom`, which `@tiptap/html` uses to render content on the server, is now a direct dependency at 21.0.4 or later (SSRF and code execution when parsing untrusted HTML). Before this it came in as an unpinned peer at 20.x.
- The `sharp` peer dependency now requires 0.35.5 or later, which fixes libvips, libheif and librsvg vulnerabilities. `sharp` decodes remote cover images in the OG image route. If your site has an older `sharp`, upgrade it.
- CI now runs `pnpm audit --prod`.
- Protocol-relative links (`//other.example`) in post content lose their `href`. sanitize-html treated them as relative URLs, which let them past the https-only rule.

## [1.0.1] - 2026-12-01

Documentation and package metadata only. No changes to the package code or API.

### Changed

- README: added an About section describing Admindoor and Radianzz, and described Admindoor as a content management platform with a link to admindoor.com.
- Copyright notices in `NOTICE` and the README now name the legal entity, Radianz Technovations Pvt Ltd. The `author` field in `package.json` uses the Radianzz brand name.
- Development: upgraded the `next` dev dependency to 16.4.6. The `next` peer dependency range (`>=16.0.0`) is unchanged.

## [1.0.0] - 2026-11-19

First public release. The package was previously distributed privately as `@radianz-group/next-blog` (0.1.0 to 0.8.0). The API is the same as 0.8.0.

### Changed

- **Breaking:** renamed from `@radianz-group/next-blog` to `admindoor-blog` and published to the public npm registry instead of GitHub Packages.
- **Breaking:** the `react` and `react-dom` peer dependencies now require 19 or later, matching what Next.js 16 needs.
- Released under the Apache License 2.0.

### Fixed

- Share list items stay scrollable from the first item when the row overflows.

### Migrating from `@radianz-group/next-blog`

1. `pnpm remove @radianz-group/next-blog && pnpm add admindoor-blog`
2. Replace `@radianz-group/next-blog` with `admindoor-blog` in imports, `transpilePackages`, CSS `@import` and Tailwind `@source` paths.
3. Remove the `@radianz-group:registry=…` line and GitHub token from your `.npmrc`, and the `NPM_RC` env var on Vercel if it only existed for this package.
4. Coming from a version before 0.8.0: remove `analytics.gtagId` from the config. UTM-tagged share links are now opt-in with `postPage.share.utm.enabled: true`.

[Unreleased]: https://github.com/Radianz-Group/admindoor-blog/compare/v2.1.0...HEAD
[2.1.0]: https://github.com/Radianz-Group/admindoor-blog/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/Radianz-Group/admindoor-blog/compare/v1.0.1...v2.0.0
[1.0.1]: https://github.com/Radianz-Group/admindoor-blog/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/Radianz-Group/admindoor-blog/releases/tag/v1.0.0
