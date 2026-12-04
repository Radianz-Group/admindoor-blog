import { z } from "zod";

import { getBlogBasePath, getBlogSearchPath } from "../next/paths";
import type { BlogContentSource, BlogPost } from "./types";

const siteSchema = z.object({
  name: z.string().min(1),
  url: z.string().url(),
  logoUrl: z.string().url().optional(),
  description: z.string().optional(),
  legalName: z.string().optional(),
  sameAs: z.array(z.string().url()).optional(),
  logoWidth: z.number().int().positive().optional(),
  logoHeight: z.number().int().positive().optional(),
  twitterHandle: z.string().optional(),
  /**
   * `<title>` format for blog pages; `%s` is the page title. Defaults to
   * `"%s - {name}"`. Blog titles are absolute, so the host's root layout
   * title template is not applied on top of this.
   */
  titleTemplate: z
    .string()
    .refine((value) => value.includes("%s"), {
      message: 'site.titleTemplate must contain "%s"',
    })
    .optional(),
});

const routesSchema = z
  .object({
    /** Blog index (listing page 1) and post prefix. Default `/blog`. */
    basePath: z.string().optional(),
    /** Prefix for listing pages 2 and up. Default `/blog/p`. */
    listingPath: z.string().optional(),
    /** Search page. Default `{basePath}/search`. */
    searchPath: z.string().optional(),
  })
  .optional();

const listingSchema = z
  .object({
    postsPerPage: z.number().int().positive().optional(),
    eyebrow: z.string().optional(),
    title: z.string().optional(),
    subtitle: z.string().optional(),
    emptyMessage: z.string().optional(),
  })
  .optional();

const searchSchema = z
  .object({
    enabled: z.boolean().optional(),
    maxQueryLength: z.number().int().positive().optional(),
    queryParam: z.string().min(1).optional(),
    placeholder: z.string().optional(),
    emptyResultsMessage: z.string().optional(),
    fieldWeights: z
      .object({
        title: z.number().nonnegative().optional(),
        tags: z.number().nonnegative().optional(),
        primaryTopic: z.number().nonnegative().optional(),
        excerpt: z.number().nonnegative().optional(),
      })
      .optional(),
  })
  .optional();

const REMOVED_ADMINDOOR_SHORTHAND =
  'content: { type: "admindoor", apiUrl } was removed in 2.0. Use ' +
  'content: createAdmindoorSource({ projectId }) from "admindoor-blog/adapters/admindoor", ' +
  "or any object with a getPosts() method.";

/** Any object with `getPosts()`; the Admindoor adapter is one of them. */
const contentSchema = z.custom<BlogContentSource>(
  (value) =>
    typeof value === "object" &&
    value !== null &&
    "getPosts" in value &&
    typeof (value as BlogContentSource).getPosts === "function",
  {
    error: (issue) =>
      typeof issue.input === "object" &&
      issue.input !== null &&
      (issue.input as { type?: unknown }).type === "admindoor"
        ? REMOVED_ADMINDOOR_SHORTHAND
        : "content must be an object with a getPosts() method",
  },
);

/** Resolve the URL shared for a post; receives the default (site url + post path). */
export type BlogShareUrlResolver = (post: BlogPost, defaultUrl: string) => string;

const shareUrlResolverSchema = z.custom<BlogShareUrlResolver>(
  (value) => typeof value === "function",
  { message: "postPage.share.getUrl must be a function" },
);

const shareChannelSchema = z.enum([
  "whatsapp",
  "x",
  "facebook",
  "linkedin",
  "telegram",
  "reddit",
  "email",
  "copy",
  "native",
]);

/** Resolves utm_content for a post (defaults to the post slug). */
export type BlogShareUtmContentResolver = (post: BlogPost) => string;

const shareUtmSchema = z
  .object({
    enabled: z.boolean().optional(),
    medium: z.string().optional(),
    campaign: z.string().optional(),
    term: z.string().optional(),
    content: z
      .union([
        z.string(),
        z.custom<BlogShareUtmContentResolver>((value) => typeof value === "function", {
          message: "postPage.share.utm.content must be a string or function",
        }),
      ])
      .optional(),
    sources: z.partialRecord(shareChannelSchema, z.string()).optional(),
    mediums: z.partialRecord(shareChannelSchema, z.string()).optional(),
  })
  .optional();

const postPageSchema = z
  .object({
    notFoundTitle: z.string().optional(),
    afterContent: z.unknown().optional(),
    share: z
      .object({
        enabled: z.boolean().optional(),
        getUrl: shareUrlResolverSchema.optional(),
        utm: shareUtmSchema,
        platforms: z
          .array(
            z.enum([
              "whatsapp",
              "x",
              "facebook",
              "linkedin",
              "telegram",
              "reddit",
              "email",
            ]),
          )
          .optional(),
      })
      .optional(),
  })
  .optional();

const validationSchema = z
  .object({
    /**
     * A post that can't be published (unusable or duplicate slug, no title
     * or excerpt, empty body, missing or invalid publish date) is logged, then
     * left out (`"drop"`, the default) or fails the build (`"fail"`).
     */
    onInvalidPost: z.enum(["drop", "fail"]).optional(),
  })
  .optional();

export const blogConfigInputSchema = z
  .object({
    site: siteSchema,
    routes: routesSchema,
    content: contentSchema,
    listing: listingSchema,
    search: searchSchema,
    locale: z.string().optional(),
    postPage: postPageSchema,
    validation: validationSchema,
  })
  .refine(
    ({ routes, search }) =>
      !search?.enabled || getBlogSearchPath({ routes }) !== getBlogBasePath({ routes }),
    {
      message:
        "routes.searchPath can't be the blog index path: the index and the search page need different URLs",
      path: ["routes", "searchPath"],
    },
  );

export type BlogConfig = z.infer<typeof blogConfigInputSchema>;
