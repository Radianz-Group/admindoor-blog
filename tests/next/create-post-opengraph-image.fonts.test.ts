import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BlogConfig } from "../../src/core/config-schema";

const imageResponseCalls = vi.hoisted(
  () => [] as { element: unknown; options: Record<string, unknown> }[],
);

vi.mock("next/og", () => ({
  ImageResponse: class extends Response {
    constructor(element: unknown, options: Record<string, unknown>) {
      super("png", { headers: { "Content-Type": "image/png" } });
      imageResponseCalls.push({ element, options });
    }
  },
}));

const { createBlogPostOpengraphImage, fitOgTitle } =
  await import("../../src/next/create-post-opengraph-image");

function configWithTitle(title: string): BlogConfig {
  return {
    site: { name: "Test Site", url: "https://www.example.com" },
    content: {
      getPosts: async () => [
        {
          slug: "no-cover",
          title,
          excerpt: "No cover image.",
          content: "<p>Hello</p>",
          publishedAt: "2024-01-16T00:00:00.000Z",
        },
      ],
    },
  };
}

const params = Promise.resolve({ slug: "no-cover" });
const devanagariFont = {
  name: "Noto Sans Devanagari",
  data: new ArrayBuffer(8),
  weight: 700 as const,
  style: "normal" as const,
};

beforeEach(() => {
  imageResponseCalls.length = 0;
});

describe("createBlogPostOpengraphImage fonts", () => {
  it("passes no fonts by default, leaving next/og's built-in font", async () => {
    await createBlogPostOpengraphImage(configWithTitle("Hello"))({ params });

    expect(imageResponseCalls[0].options).not.toHaveProperty("fonts");
  });

  it("passes supplied fonts to ImageResponse and uses them as the font family", async () => {
    await createBlogPostOpengraphImage(configWithTitle("नमस्ते दुनिया"), {
      fonts: [devanagariFont],
    })({ params });

    const { element, options } = imageResponseCalls[0];
    expect(options.fonts).toEqual([devanagariFont]);
    expect(JSON.stringify(element)).toContain('\\"Noto Sans Devanagari\\"');
  });

  it("calls a font loader once and reuses its fonts", async () => {
    const loader = vi.fn(async () => [devanagariFont]);
    const handler = createBlogPostOpengraphImage(configWithTitle("Hello"), {
      fonts: loader,
    });

    await handler({ params });
    await handler({ params });

    expect(loader).toHaveBeenCalledTimes(1);
    expect(imageResponseCalls[1].options.fonts).toEqual([devanagariFont]);
  });
});

describe("fitOgTitle", () => {
  it("keeps short titles whole at the largest size", () => {
    expect(fitOgTitle("  A short title ")).toEqual({
      text: "A short title",
      fontSize: 56,
    });
  });

  it("shrinks and shortens long titles at a word boundary", () => {
    const fitted = fitOgTitle(`${"word ".repeat(60)}end`);

    expect(fitted.fontSize).toBe(40);
    expect(fitted.text.endsWith("word…")).toBe(true);
    expect(Array.from(fitted.text).length).toBeLessThanOrEqual(141);
  });

  it("never splits a Devanagari character from its vowel sign", () => {
    // "कि" is one grapheme made of two code points.
    const fitted = fitOgTitle("कि".repeat(200));

    expect(fitted.text.endsWith("कि…")).toBe(true);
  });
});
