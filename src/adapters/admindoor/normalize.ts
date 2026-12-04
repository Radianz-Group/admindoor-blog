import { tiptapJsonToSanitizedHtml } from "../../content/tiptap-content";
import { parsePostDate } from "../../core/dates";
import type { BlogPost, BlogPostFaq, BlogPostSeo } from "../../core/types";
import type { AdmindoorBlogPost, AdmindoorBlogSeo } from "./api-types";

/** Newest first. Posts without a valid publish date go last. */
export function sortPostsByDate(posts: BlogPost[]): BlogPost[] {
  const time = (post: BlogPost) =>
    parsePostDate(post.publishedAt) ?? Number.NEGATIVE_INFINITY;
  return [...posts].sort((a, b) => {
    const [first, second] = [time(a), time(b)];
    return first === second ? 0 : first < second ? 1 : -1;
  });
}

function normalizeSeoFaqs(faqs: AdmindoorBlogSeo["faqs"]): BlogPostFaq[] | undefined {
  if (!Array.isArray(faqs)) {
    return undefined;
  }

  const normalized = faqs
    .map((faq) => {
      const question = typeof faq.question === "string" ? faq.question.trim() : "";
      const answer = typeof faq.answer === "string" ? faq.answer.trim() : "";

      if (!question || !answer) {
        return null;
      }

      return { question, answer };
    })
    .filter((faq): faq is BlogPostFaq => faq !== null);

  return normalized.length > 0 ? normalized : undefined;
}

export function normalizeSeo(
  rawSeo: AdmindoorBlogSeo | undefined,
): BlogPostSeo | undefined {
  if (!rawSeo) {
    return undefined;
  }

  const title = typeof rawSeo.title === "string" ? rawSeo.title.trim() : undefined;
  const description =
    typeof rawSeo.description === "string" ? rawSeo.description.trim() : undefined;
  const primaryTopic =
    typeof rawSeo.primaryTopic === "string" ? rawSeo.primaryTopic.trim() : undefined;
  const targetQuery =
    typeof rawSeo.targetQuery === "string" ? rawSeo.targetQuery.trim() : undefined;
  const summary =
    typeof rawSeo.summary === "string" ? rawSeo.summary.trim() : undefined;
  const featuredImage =
    typeof rawSeo.featuredImage === "string" &&
    rawSeo.featuredImage.startsWith("https://")
      ? rawSeo.featuredImage
      : undefined;
  const schemaType =
    typeof rawSeo.schemaType === "string" ? rawSeo.schemaType.trim() : undefined;
  const tags = Array.isArray(rawSeo.tags)
    ? rawSeo.tags
        .filter((tag): tag is string => typeof tag === "string")
        .map((tag) => tag.trim())
        .filter(Boolean)
    : undefined;
  const keyTakeaways = Array.isArray(rawSeo.keyTakeaways)
    ? rawSeo.keyTakeaways
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
    : undefined;
  const faqs = normalizeSeoFaqs(rawSeo.faqs);
  const robotsIndex =
    typeof rawSeo.robotsIndex === "boolean" ? rawSeo.robotsIndex : undefined;

  if (
    !title &&
    !description &&
    !primaryTopic &&
    !targetQuery &&
    !summary &&
    !featuredImage &&
    !schemaType &&
    !tags?.length &&
    !keyTakeaways?.length &&
    !faqs?.length &&
    robotsIndex === undefined
  ) {
    return undefined;
  }

  return {
    title,
    description,
    primaryTopic,
    targetQuery,
    summary,
    featuredImage,
    schemaType,
    tags,
    keyTakeaways,
    faqs,
    robotsIndex,
  };
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * Maps one Admindoor post to a `BlogPost`, without judging it. Missing text
 * fields become `""`; the data layer's validation layer (`validatePosts`)
 * then leaves out, and logs, any post that can't be published.
 *
 * The publish date is `publishedAt`, or `createdAt` when `publishedAt` is
 * missing or blank. `updatedAt` is dropped when it's the same moment as the
 * publish date.
 */
export function normalizeAdmindoorPost(raw: AdmindoorBlogPost): BlogPost {
  const post: AdmindoorBlogPost =
    typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw : {};
  const publishedAt = text(post.publishedAt).trim()
    ? text(post.publishedAt)
    : text(post.createdAt);
  const publishedTime = parsePostDate(publishedAt);
  const updatedAt =
    typeof post.updatedAt === "string" &&
    post.updatedAt !== "" &&
    (publishedTime === undefined || parsePostDate(post.updatedAt) !== publishedTime)
      ? post.updatedAt
      : undefined;

  const seo = normalizeSeo(post.seo);
  const authorImage =
    typeof post.author?.image === "string" && post.author.image.startsWith("https://")
      ? post.author.image
      : undefined;

  return {
    slug: text(post.urlSlug),
    title: text(post.title),
    excerpt: text(post.excerpt).trim(),
    content: tiptapJsonToSanitizedHtml(post.content),
    publishedAt,
    updatedAt,
    imageUrl: seo?.featuredImage,
    author: typeof post.author?.name === "string" ? post.author.name : undefined,
    authorImage,
    authorAbout:
      typeof post.author?.about === "string" ? post.author.about.trim() : undefined,
    seo,
  };
}
