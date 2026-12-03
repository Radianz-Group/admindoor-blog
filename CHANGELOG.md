# Changelog

All notable changes to `admindoor-blog` are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- Links in post content now keep exactly the `target` and `rel` the CMS sent. Before this, every link was given `target="_blank" rel="noopener noreferrer nofollow"`, whatever Admindoor sent. That made links to your own pages `nofollow`, so they counted for nothing in search.
- TipTap no longer adds its default `target="_blank"` and `rel="noopener noreferrer nofollow"` to links that don't set them. A link without `target` or `rel` in the CMS is rendered without them.
- Inline code, code blocks, strikethrough and horizontal rules from the CMS are no longer removed from post content, and numbered lists keep their `start` number. The sanitizer was dropping `<code>`, `<pre>`, `<s>`, `<hr>` and `<ol start>`.
- Blog page titles no longer show the site name twice when the site's root layout sets a title template (for example `%s | Site`). Every blog `<title>` is now returned as `{ absolute }`, so the root template isn't applied on top. Sites without a root template get the same titles as before.
- `og:locale` is now in the Open Graph `language_TERRITORY` form (`en_IN`) instead of the BCP 47 form (`en-IN`). JSON-LD `inLanguage` is unchanged.

### Added

- `site.titleTemplate` sets the `<title>` format for blog pages. `%s` is the page title, and the default is `"%s - {site.name}"`. Use it to match the separator the rest of your site uses, for example `"%s | Your Site"`.

### Security

- Upgraded runtime dependencies with known vulnerabilities: `sanitize-html` to 2.18.2 (XSS bypasses), `@tiptap/*` to 3.35.1 (`__proto__` attribute injection and ReDoS) and `zod` to 4. `happy-dom`, which `@tiptap/html` uses to render content on the server, is now a direct dependency at 21.0.4 or later (SSRF and code execution when parsing untrusted HTML). Before this it came in as an unpinned peer at 20.x.
- The `sharp` peer dependency now requires 0.35.5 or later, which fixes libvips, libheif and librsvg vulnerabilities. `sharp` decodes remote cover images in the OG image route. If your site has an older `sharp`, upgrade it.
- CI now runs `pnpm audit --prod`.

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

[Unreleased]: https://github.com/Radianz-Group/admindoor-blog/compare/v1.0.1...HEAD
[1.0.1]: https://github.com/Radianz-Group/admindoor-blog/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/Radianz-Group/admindoor-blog/releases/tag/v1.0.0
