import { describe, expect, it } from "vitest";

import {
  sanitizeBlogHtml,
  tiptapJsonToSanitizedHtml,
} from "../../src/content/tiptap-content";

describe("sanitizeBlogHtml", () => {
  it("strips scripts and data attributes", () => {
    const html =
      '<p onclick="alert(1)" data-testid="x">Safe</p><script>alert("xss")</script>';

    expect(sanitizeBlogHtml(html)).toBe("<p>Safe</p>");
  });

  it("allows only https links and images", () => {
    const html =
      '<a href="http://insecure.example">Bad link</a><a href="https://secure.example">Good link</a><img src="http://bad.example/x.jpg" /><img src="https://cdn.example/x.jpg" alt="Hero" />';
    const sanitized = sanitizeBlogHtml(html);

    expect(sanitized).toContain('href="https://secure.example"');
    expect(sanitized).not.toContain("http://insecure.example");
    expect(sanitized).not.toContain("http://bad.example");
    expect(sanitized).toContain('src="https://cdn.example/x.jpg"');
    expect(sanitized).not.toContain("rel=");
    expect(sanitized).not.toContain("target=");
    expect(sanitized).toContain('loading="lazy"');
    expect(sanitized).toContain('decoding="async"');
  });

  it("keeps mailto and tel links but strips unsafe and http schemes", () => {
    const sanitized = sanitizeBlogHtml(
      '<a href="mailto:hello@example.com">Mail</a>' +
        '<a href="tel:+911234567890">Call</a>' +
        '<a href="http://insecure.example">Http</a>' +
        '<a href="//other.example/x">Protocol-relative</a>' +
        '<a href="javascript:alert(1)">Js</a>' +
        '<a href="data:text/html,x">Data</a>' +
        '<img src="mailto:x@example.com" />',
    );

    expect(sanitized).toBe(
      '<a href="mailto:hello@example.com">Mail</a>' +
        '<a href="tel:+911234567890">Call</a>' +
        "<a>Http</a><a>Protocol-relative</a><a>Js</a><a>Data</a>" +
        '<img loading="lazy" decoding="async" />',
    );
  });

  it("keeps underline", () => {
    expect(sanitizeBlogHtml("<p><u>Underlined</u></p>")).toBe(
      "<p><u>Underlined</u></p>",
    );
  });

  it("keeps link target and rel exactly as given", () => {
    const html =
      '<a href="https://a.example" target="_blank" rel="noopener">A</a>' +
      '<a href="/b" rel="nofollow ugc">B</a><a href="#c">C</a>';

    expect(sanitizeBlogHtml(html)).toBe(html);
  });
});

describe("tiptapJsonToSanitizedHtml", () => {
  it("converts TipTap JSON to sanitized HTML", () => {
    const html = tiptapJsonToSanitizedHtml({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Hello " },
            { type: "text", marks: [{ type: "bold" }], text: "world" },
          ],
        },
      ],
    });

    expect(html).toMatchInlineSnapshot(`"<p>Hello <strong>world</strong></p>"`);
  });

  it("does not add TipTap's default target or rel to links", () => {
    const html = tiptapJsonToSanitizedHtml({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Read next",
              marks: [{ type: "link", attrs: { href: "https://a.example/next" } }],
            },
          ],
        },
      ],
    });

    expect(html).toBe('<p><a href="https://a.example/next">Read next</a></p>');
  });

  it("renders underline marks and mailto/tel links from TipTap JSON", () => {
    const html = tiptapJsonToSanitizedHtml({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Note", marks: [{ type: "underline" }] },
            {
              type: "text",
              text: " email",
              marks: [{ type: "link", attrs: { href: "mailto:hello@example.com" } }],
            },
            {
              type: "text",
              text: " call",
              marks: [{ type: "link", attrs: { href: "tel:+911234567890" } }],
            },
          ],
        },
      ],
    });

    expect(html).toBe(
      "<p><u>Note</u>" +
        '<a href="mailto:hello@example.com"> email</a>' +
        '<a href="tel:+911234567890"> call</a></p>',
    );
  });

  it("keeps code, strike, code blocks, rules and list start as sent", () => {
    const html = tiptapJsonToSanitizedHtml({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "npm i", marks: [{ type: "code" }] },
            { type: "text", text: " old", marks: [{ type: "strike" }] },
          ],
        },
        { type: "codeBlock", content: [{ type: "text", text: "const a = 1;" }] },
        { type: "horizontalRule" },
        {
          type: "orderedList",
          attrs: { start: 4 },
          content: [
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "Four" }] },
              ],
            },
          ],
        },
      ],
    });

    expect(html).toBe(
      "<p><code>npm i</code><s> old</s></p>" +
        "<pre><code>const a = 1;</code></pre>" +
        "<hr />" +
        '<ol start="4"><li><p>Four</p></li></ol>',
    );
  });

  it("sanitizes raw HTML strings", () => {
    expect(tiptapJsonToSanitizedHtml("<p>Hello</p><script>alert(1)</script>")).toBe(
      "<p>Hello</p>",
    );
  });

  it("returns an empty string for invalid content", () => {
    expect(tiptapJsonToSanitizedHtml(null)).toBe("");
    expect(tiptapJsonToSanitizedHtml({ type: "paragraph" })).toBe("");
  });

  it("skips unsupported node types without throwing", () => {
    const html = tiptapJsonToSanitizedHtml({
      type: "doc",
      content: [
        { type: "customEmbed", attrs: { url: "https://evil.example/embed" } },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Still visible" }],
        },
      ],
    });

    expect(html).toBe("<p>Still visible</p>");
    expect(html).not.toContain("customEmbed");
    expect(html).not.toContain("evil.example");
  });

  it("salvages supported content nested inside unsupported nodes", () => {
    const html = tiptapJsonToSanitizedHtml({
      type: "doc",
      content: [
        {
          type: "callout",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Nested paragraph" }],
            },
          ],
        },
      ],
    });

    expect(html).toBe("<p>Nested paragraph</p>");
  });

  it("strips unsupported marks while keeping text", () => {
    const html = tiptapJsonToSanitizedHtml({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Highlighted",
              marks: [{ type: "highlight" }, { type: "bold" }],
            },
          ],
        },
      ],
    });

    expect(html).toBe("<p><strong>Highlighted</strong></p>");
  });

  it("converts TipTap table JSON to sanitized HTML", () => {
    const html = tiptapJsonToSanitizedHtml({
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [
                    { type: "paragraph", content: [{ type: "text", text: "Header" }] },
                  ],
                },
                {
                  type: "tableHeader",
                  content: [
                    { type: "paragraph", content: [{ type: "text", text: "Value" }] },
                  ],
                },
              ],
            },
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    { type: "paragraph", content: [{ type: "text", text: "Row 1" }] },
                  ],
                },
                {
                  type: "tableCell",
                  content: [
                    { type: "paragraph", content: [{ type: "text", text: "Data" }] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    expect(html).toContain("<table>");
    expect(html).toContain("<tr>");
    expect(html).toMatch(/<th[\s>]/);
    expect(html).toMatch(/<td[\s>]/);
    expect(html).toContain("Header");
    expect(html).toContain("Data");
  });
});
