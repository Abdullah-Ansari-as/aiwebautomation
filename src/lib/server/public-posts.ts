import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { COLLECTIONS } from "../../../db/schema.mjs";
import { articleCategories } from "@/data/categories";
import type { PostDoc } from "@/lib/post-content";
import { isValidSlug, type PostFormat } from "@/lib/post-options";
import { logServerError } from "./log";
import { getCollection, isDatabaseConfigured } from "./mongodb";
import type { PostDocument, PostImage, PostSeo } from "./posts";

/**
 * Public reads of admin-written posts. Only posts that are published (or
 * scheduled with a time that has passed) AND public are ever returned;
 * internal notes and editing metadata are never included.
 *
 * Results are cached ("use cache") and tagged: saving a post refreshes the
 * "posts" / "post-<slug>" tags immediately. A scheduled post becomes visible
 * on time because the cache lifetime is cut to end at the next scheduled
 * publish time.
 */

/** Posts in this category are listed on the How-To Guides tab (/guides). */
export const GUIDE_POST_CATEGORY = "how-to-guides";
const technologyCategories = new Set<string>(["technology", ...articleCategories.filter((c) => c.isTechnologyTopic).map((c) => c.slug)]);
/** Posts listed on the Technology tab (/technology): the "technology" category or one of the technology topics. */
export function isTechnologyPost(post: { categories: string[] }): boolean {
  return post.categories.some((c) => technologyCategories.has(c));
}
export function isGuidePost(post: { categories: string[] }): boolean {
  return post.categories.includes(GUIDE_POST_CATEGORY);
}

/** Cover used when a post has no featured image (the site's generated social image). */
export const DEFAULT_POST_COVER = "/opengraph-image";

export interface PublicPostSummary {
  slug: string;
  title: string;
  excerpt: string;
  cover: string;
  coverAlt: string;
  categories: string[];
  tags: string[];
  authorName: string;
  /** Calendar day (YYYY-MM-DD, UTC), the same shape as the file-based articles use. */
  publishedAt: string;
  updatedAt: string;
  /** Full timestamp, for ordering posts published on the same day. */
  publishedTimestamp: string;
  readingTime: number;
  isFeatured: boolean;
  /** False when the post is set to noindex (kept out of the sitemap). */
  indexable: boolean;
}

export interface PublicPost extends PublicPostSummary {
  content: PostDoc;
  featuredImage: PostImage | null;
  gallery: PostImage[];
  postFormat: PostFormat;
  formatUrl: string | null;
  relatedSlugs: string[];
  seo: PostSeo;
}

const visibleFilter = (now: Date) => ({ status: { $in: ["published", "scheduled"] as PostDocument["status"][] }, visibility: "public" as const, publishedAt: { $lte: now } });

/** Ends the cache entry when the next scheduled post is due (between 1 minute and 1 hour from now). */
async function cacheUntilNextScheduled(now: Date): Promise<void> {
  const next = await (await getCollection<PostDocument>(COLLECTIONS.posts)).findOne(
    { status: { $in: ["published", "scheduled"] }, visibility: "public", publishedAt: { $gt: now } },
    { sort: { publishedAt: 1 }, projection: { publishedAt: 1 } },
  );
  if (next?.publishedAt) {
    const seconds = Math.ceil((next.publishedAt.getTime() - now.getTime()) / 1000);
    cacheLife({ stale: 60, revalidate: Math.min(3600, Math.max(60, seconds)), expire: 86_400 });
  } else {
    cacheLife("hours");
  }
}

function toSummary(doc: PostDocument): PublicPostSummary {
  return {
    slug: doc.slug,
    title: doc.title,
    excerpt: doc.excerpt,
    cover: doc.featuredImage?.url ?? DEFAULT_POST_COVER,
    coverAlt: doc.featuredImage?.alt || doc.title,
    categories: doc.categories,
    tags: doc.tags,
    authorName: doc.authorName,
    publishedAt: (doc.publishedAt ?? doc.createdAt).toISOString().slice(0, 10),
    updatedAt: doc.updatedAt.toISOString().slice(0, 10),
    publishedTimestamp: (doc.publishedAt ?? doc.createdAt).toISOString(),
    readingTime: doc.readingTime,
    isFeatured: doc.isFeatured,
    indexable: doc.seo?.robotsIndex !== false,
  };
}

/** All published posts, newest first (summaries, no body). */
export async function getPublishedPosts(): Promise<PublicPostSummary[]> {
  "use cache";
  cacheTag("posts");
  if (!isDatabaseConfigured()) {
    cacheLife("hours");
    return [];
  }
  try {
    const now = new Date();
    const docs = await (await getCollection<PostDocument>(COLLECTIONS.posts))
      .find(visibleFilter(now), { projection: { content: 0, contentText: 0, internalNotes: 0, gallery: 0 } })
      .sort({ publishedAt: -1 })
      .limit(500)
      .toArray();
    await cacheUntilNextScheduled(now);
    return docs.map(toSummary);
  } catch (error) {
    logServerError("[posts] public list unavailable", error);
    cacheLife("minutes");
    return [];
  }
}

/** One published post by its URL slug, or null (drafts, private, trashed and not-yet-due posts are null). */
export async function getPublishedPostBySlug(slug: string): Promise<PublicPost | null> {
  "use cache";
  cacheTag("posts", `post-${slug}`);
  if (!isDatabaseConfigured() || !isValidSlug(slug)) {
    cacheLife("hours");
    return null;
  }
  try {
    const now = new Date();
    const doc = await (await getCollection<PostDocument>(COLLECTIONS.posts)).findOne({ slug, ...visibleFilter(now) }, { projection: { internalNotes: 0, contentText: 0 } });
    if (!doc) {
      await cacheUntilNextScheduled(now);
      return null;
    }
    cacheLife("hours");
    return {
      ...toSummary(doc),
      content: doc.content,
      featuredImage: doc.featuredImage,
      gallery: doc.gallery,
      postFormat: doc.postFormat,
      formatUrl: doc.formatUrl,
      relatedSlugs: doc.relatedSlugs,
      seo: doc.seo,
    };
  } catch (error) {
    logServerError("[posts] public post unavailable", error);
    cacheLife("minutes");
    return null;
  }
}

/** Names of categories created in the admin (built-in ones come from src/data/categories.ts). */
export async function getCustomCategories(): Promise<{ slug: string; name: string }[]> {
  "use cache";
  cacheTag("post-categories");
  cacheLife("hours");
  if (!isDatabaseConfigured()) return [];
  try {
    const docs = await (await getCollection<{ slug: string; name: string }>(COLLECTIONS.postCategories)).find({}, { projection: { _id: 0, slug: 1, name: 1 } }).limit(500).toArray();
    return docs.map((d) => ({ slug: d.slug, name: d.name }));
  } catch {
    return [];
  }
}
