import { ImageResponse } from "next/og";

import type { BlogConfig } from "../core/config-schema";
import { getSharedBlogDataLayer } from "../core/create-data-layer";
import { getBlogPostFeaturedImage, getBlogPostSeoTitle } from "../seo/helpers";

export const BLOG_OG_IMAGE_SIZE = {
  width: 1200,
  height: 630,
} as const;

export const BLOG_OG_IMAGE_CONTENT_TYPE = "image/jpeg";

/** A font for the generated card, in the shape `ImageResponse` takes (TTF, OTF or WOFF data). */
export type BlogOgImageFont = NonNullable<
  NonNullable<ConstructorParameters<typeof ImageResponse>[1]>["fonts"]
>[number];

export interface CreateBlogPostOpengraphImageOptions {
  /**
   * Fonts for the card generated when a post has no cover image. Optional:
   * without them, `next/og` uses its built-in Latin font and downloads Noto
   * fonts from Google Fonts for other scripts while rendering, and renders
   * boxes if that download fails.
   *
   * Supplied fonts replace the built-in font, so include one for every script
   * your titles use, Latin included. Pass an array, or a function that loads
   * them (it runs once, on the first card).
   */
  fonts?: BlogOgImageFont[] | (() => BlogOgImageFont[] | Promise<BlogOgImageFont[]>);
}

interface OpengraphImageParams {
  params: Promise<{
    slug: string;
  }>;
}

const MAX_TITLE_GRAPHEMES = 140;

/**
 * Shortens a title for the card and picks a font size, so long titles stay
 * inside it. Counts graphemes, not code units, so a cut never splits a
 * character from its combining marks (Devanagari vowel signs, emoji).
 */
export function fitOgTitle(title: string): { text: string; fontSize: number } {
  const graphemes = Array.from(
    new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(title.trim()),
    (part) => part.segment,
  );

  let text = graphemes.join("");
  if (graphemes.length > MAX_TITLE_GRAPHEMES) {
    const cut = graphemes.slice(0, MAX_TITLE_GRAPHEMES).join("");
    const lastSpace = cut.lastIndexOf(" ");
    text = `${(lastSpace > MAX_TITLE_GRAPHEMES / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
  }

  const length = Math.min(graphemes.length, MAX_TITLE_GRAPHEMES);
  const fontSize = length <= 60 ? 56 : length <= 100 ? 48 : 40;
  return { text, fontSize };
}

async function optimizeCoverImage(input: Buffer): Promise<Buffer | null> {
  try {
    const sharpModule = await import("sharp");
    const sharp = sharpModule.default;
    return await sharp(input)
      .rotate()
      .resize(BLOG_OG_IMAGE_SIZE.width, BLOG_OG_IMAGE_SIZE.height, {
        fit: "cover",
        position: "centre",
      })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer();
  } catch {
    return null;
  }
}

function buildFallbackCard(
  config: BlogConfig,
  title: string,
  fonts: BlogOgImageFont[] | undefined,
): ImageResponse {
  const fitted = fitOgTitle(title);
  const fontFamily = fonts?.length
    ? [...new Set(fonts.map((font) => JSON.stringify(font.name)))].join(", ")
    : "sans-serif";

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-end",
        padding: 64,
        background: "linear-gradient(145deg, #0f172a 0%, #1e293b 55%, #334155 100%)",
        color: "#f8fafc",
        fontFamily,
      }}
    >
      <div style={{ fontSize: 28, opacity: 0.75, marginBottom: 16 }}>
        {config.site.name}
      </div>
      <div
        style={{
          fontSize: fitted.fontSize,
          fontWeight: 700,
          lineHeight: 1.2,
          maxWidth: 1000,
        }}
      >
        {fitted.text}
      </div>
    </div>,
    {
      ...BLOG_OG_IMAGE_SIZE,
      ...(fonts?.length ? { fonts } : {}),
    },
  );
}

/**
 * Factory for App Router `opengraph-image.tsx` / `twitter-image.tsx`.
 * Serves the post cover as a 1200×630 JPEG so WhatsApp and similar
 * crawlers accept the embed image (large CDN PNGs are often dropped).
 */
export function createBlogPostOpengraphImage(
  config: BlogConfig,
  options: CreateBlogPostOpengraphImageOptions = {},
) {
  const dataLayer = getSharedBlogDataLayer(config);
  let fontsPromise: Promise<BlogOgImageFont[] | undefined> | undefined;

  function loadFonts(): Promise<BlogOgImageFont[] | undefined> {
    if (!fontsPromise) {
      const { fonts } = options;
      fontsPromise = Promise.resolve(typeof fonts === "function" ? fonts() : fonts);
      // Don't keep a failed load: the next card tries again.
      fontsPromise.catch(() => {
        fontsPromise = undefined;
      });
    }
    return fontsPromise;
  }

  async function fallbackCard(title: string): Promise<ImageResponse> {
    return buildFallbackCard(config, title || config.site.name, await loadFonts());
  }

  return async function BlogPostOpengraphImage({
    params,
  }: OpengraphImageParams): Promise<Response> {
    const { slug } = await params;
    const post = await dataLayer.getPostBySlug(slug);
    const title = post ? getBlogPostSeoTitle(post) : config.site.name;
    const coverUrl = post ? getBlogPostFeaturedImage(post) : undefined;

    if (!coverUrl) {
      return fallbackCard(title);
    }

    try {
      const upstream = await fetch(coverUrl, {
        next: { revalidate: 86_400 },
      });

      if (!upstream.ok) {
        return fallbackCard(title);
      }

      const input = Buffer.from(await upstream.arrayBuffer());
      const optimized = await optimizeCoverImage(input);
      const body = new Uint8Array(optimized ?? input);
      const contentType = optimized
        ? BLOG_OG_IMAGE_CONTENT_TYPE
        : (upstream.headers.get("content-type") ?? "image/png");

      return new Response(body, {
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "public, immutable, no-transform, max-age=31536000",
        },
      });
    } catch {
      return fallbackCard(title);
    }
  };
}
