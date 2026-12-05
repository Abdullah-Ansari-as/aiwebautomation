import "server-only";
import { ObjectId, type Filter } from "mongodb";
import { COLLECTIONS } from "../../../db/schema.mjs";
import { articles } from "@/data/articles";
import { articleCategories } from "@/data/categories";
import { requireAdmin } from "@/lib/auth/session";
import type { PostDoc } from "@/lib/post-content";
import { POSTS_MIN_ROLE, POSTS_PAGE_SIZE, slugify, type PostFormat, type PostSort, type PostStatus } from "@/lib/post-options";
import { adminUsersCollection } from "./admin-users-store";
import { toObjectId } from "./ids";
import { getCollection, isDuplicateKeyError } from "./mongodb";

/**
 * Posts written in the admin (Website → Posts). Every function here checks
 * the admin session and role itself (Data Access Layer). Public pages read
 * through public-posts.ts, which only ever returns published, public posts.
 *
 * Status model:
 *  - draft / private: never public;
 *  - published: public once publishedAt is in the past;
 *  - scheduled: like published, but publishedAt is in the future, so it stays
 *    hidden until then (checked on every read — no background job needed);
 *  - trash: hidden; Restore puts back the status it had before.
 */

export interface PostImage {
  url: string;
  alt: string;
  caption: string;
  width: number | null;
  height: number | null;
}

export interface PostSeo {
  title: string;
  description: string;
  focusKeyword: string;
  additionalKeywords: string[];
  canonicalUrl: string | null;
  robotsIndex: boolean;
  robotsFollow: boolean;
  ogTitle: string;
  ogDescription: string;
  ogImage: string | null;
  twitterTitle: string;
  twitterDescription: string;
  twitterImage: string | null;
}

export interface PostDocument {
  _id: ObjectId;
  title: string;
  slug: string;
  excerpt: string;
  content: PostDoc;
  contentText: string;
  featuredImage: PostImage | null;
  gallery: PostImage[];
  categories: string[];
  tags: string[];
  status: PostStatus;
  statusBeforeTrash: PostStatus | null;
  visibility: "public" | "private";
  authorId: string;
  authorName: string;
  publishedAt: Date | null;
  deletedAt: Date | null;
  postFormat: PostFormat;
  formatUrl: string | null;
  allowComments: boolean;
  allowTrackbacks: boolean;
  isFeatured: boolean;
  readingTime: number;
  internalNotes: string;
  relatedSlugs: string[];
  seo: PostSeo;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

/** Everything the editor sends (already validated by the action). */
export interface PostInput {
  title: string;
  slug: string;
  /** True when the slug was generated from the title (so a clash may be resolved automatically). */
  slugIsAuto: boolean;
  excerpt: string;
  content: PostDoc;
  contentText: string;
  featuredImage: PostImage | null;
  gallery: PostImage[];
  categories: string[];
  tags: string[];
  authorId: string;
  postFormat: PostFormat;
  formatUrl: string | null;
  allowComments: boolean;
  allowTrackbacks: boolean;
  isFeatured: boolean;
  readingTime: number;
  internalNotes: string;
  relatedSlugs: string[];
  seo: PostSeo;
  /** Publish date/time chosen in the editor (UTC), if any. */
  publishAt: Date | null;
}

export type SaveIntent = "draft" | "publish" | "schedule" | "private" | "update";
export type PostListTab = "all" | "published" | "draft" | "scheduled" | "private" | "trash";

export interface PostListItem {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  featuredImage: PostImage | null;
  authorName: string;
  categories: string[];
  status: PostStatus;
  publishedAt: string | null;
  updatedAt: string;
  createdAt: string;
}

export interface PostDetail extends Omit<PostDocument, "_id" | "publishedAt" | "deletedAt" | "createdAt" | "updatedAt"> {
  id: string;
  /** Status as visitors experience it (a scheduled post whose time has passed is published). */
  effectiveStatus: PostStatus;
  publishedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type SaveResult = { ok: true; id: string; slug: string; status: PostStatus; previousSlug: string | null } | { ok: false; error: string; fieldErrors?: Record<string, string> };

export const postsCollection = () => getCollection<PostDocument>(COLLECTIONS.posts);
export const postCategoriesCollection = () => getCollection<{ _id: ObjectId; slug: string; name: string; createdBy: string; createdAt: Date }>(COLLECTIONS.postCategories);

/** Slugs of the original file-based articles: reserved, so /blog/<slug> can never point at two articles. */
const RESERVED_SLUGS = new Set(articles.map((a) => a.slug));

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug);
}

export function effectiveStatus(doc: Pick<PostDocument, "status" | "publishedAt">, now = new Date()): PostStatus {
  return doc.status === "scheduled" && doc.publishedAt && doc.publishedAt <= now ? "published" : doc.status;
}

/** Works out the stored status and publish moment for a save. */
export function resolvePublishing(
  intent: SaveIntent,
  requested: Date | null,
  current: Pick<PostDocument, "status" | "publishedAt"> | null,
  now = new Date(),
): { status: PostStatus; publishedAt: Date | null } | { error: string } {
  const future = requested !== null && requested.getTime() > now.getTime();
  const publishNow = () => (future ? { status: "scheduled" as const, publishedAt: requested } : { status: "published" as const, publishedAt: requested ?? (current?.status === "published" ? current.publishedAt : null) ?? now });
  switch (intent) {
    case "draft":
      return { status: "draft", publishedAt: requested ?? current?.publishedAt ?? null };
    case "publish":
      return publishNow();
    case "schedule":
      if (!future) return { error: "Choose a date and time in the future to schedule this post." };
      return { status: "scheduled", publishedAt: requested };
    case "private":
      return { status: "private", publishedAt: requested ?? current?.publishedAt ?? now };
    case "update": {
      const status = current ? effectiveStatus(current, now) : "draft";
      if (status === "trash") return { error: "Restore this post from the Trash before editing it." };
      if (status === "published" || status === "scheduled") return publishNow();
      return { status, publishedAt: requested ?? current?.publishedAt ?? (status === "private" ? now : null) };
    }
  }
}

/** Returns a free slug: the requested one, or (for generated slugs) the first free "-2", "-3"… variant. */
async function claimSlug(slug: string, excludeId: ObjectId | null, allowSuffix: boolean): Promise<{ slug: string } | { error: string }> {
  const collection = await postsCollection();
  const taken = async (candidate: string) =>
    isReservedSlug(candidate) || (await collection.countDocuments({ slug: candidate, ...(excludeId && { _id: { $ne: excludeId } }) }, { limit: 1 })) > 0;
  if (!(await taken(slug))) return { slug };
  if (!allowSuffix) return { error: isReservedSlug(slug) ? "This URL is used by an existing article. Choose a different one." : "Another post already uses this URL. Choose a different one." };
  for (let n = 2; n <= 50; n++) {
    const candidate = `${slug.slice(0, 115)}-${n}`;
    if (!(await taken(candidate))) return { slug: candidate };
  }
  return { error: "Couldn't find a free URL for this title. Edit the URL manually." };
}

/** The site's public author name ("By Hannah"), offered first and preselected on new posts. */
export const DEFAULT_POST_AUTHOR = { id: "hannah", name: "Hannah" } as const;

/** Hannah (the site's author name), the super admin and active team members with the admin role: who may be shown as a post's author. */
export async function listAuthors(): Promise<{ id: string; name: string }[]> {
  await requireAdmin(POSTS_MIN_ROLE);
  const site = { ...DEFAULT_POST_AUTHOR };
  const superadmin = { id: "superadmin", name: process.env.ADMIN_NAME?.trim() || "Super admin" };
  try {
    const members = await (await adminUsersCollection()).find({ active: true, role: "admin" }, { projection: { name: 1 } }).sort({ name: 1 }).limit(200).toArray();
    return [site, superadmin, ...members.map((m) => ({ id: m._id.toHexString(), name: m.name }))];
  } catch {
    return [site, superadmin];
  }
}

async function resolveAuthor(authorId: string, fallback: { userId: string; name: string }): Promise<{ id: string; name: string }> {
  const authors = await listAuthors();
  return authors.find((a) => a.id === authorId) ?? authors.find((a) => a.id === fallback.userId) ?? { id: fallback.userId, name: fallback.name };
}

function toDetail(doc: PostDocument): PostDetail {
  const { _id, publishedAt, deletedAt, createdAt, updatedAt, ...rest } = doc;
  return {
    ...rest,
    id: _id.toHexString(),
    effectiveStatus: effectiveStatus(doc),
    publishedAt: publishedAt?.toISOString() ?? null,
    deletedAt: deletedAt?.toISOString() ?? null,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export async function createPost(input: PostInput, intent: SaveIntent): Promise<SaveResult> {
  const session = await requireAdmin(POSTS_MIN_ROLE);
  const publishing = resolvePublishing(intent === "update" ? "draft" : intent, input.publishAt, null);
  if ("error" in publishing) return { ok: false, error: publishing.error, fieldErrors: { publishAt: publishing.error } };
  const slug = await claimSlug(input.slug, null, input.slugIsAuto);
  if ("error" in slug) return { ok: false, error: slug.error, fieldErrors: { slug: slug.error } };
  const author = await resolveAuthor(input.authorId, session);
  const now = new Date();
  const actor = `${session.name} (${session.email})`;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { slugIsAuto, publishAt, authorId, ...fields } = input;
  const doc: PostDocument = {
    ...fields,
    _id: new ObjectId(),
    slug: slug.slug,
    status: publishing.status,
    statusBeforeTrash: null,
    visibility: publishing.status === "private" ? "private" : "public",
    authorId: author.id,
    authorName: author.name,
    publishedAt: publishing.publishedAt,
    deletedAt: null,
    createdBy: actor,
    updatedBy: actor,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await (await postsCollection()).insertOne(doc);
  } catch (error) {
    if (isDuplicateKeyError(error)) return { ok: false, error: "Another post just took this URL. Choose a different one.", fieldErrors: { slug: "This URL is already used." } };
    throw error;
  }
  return { ok: true, id: doc._id.toHexString(), slug: doc.slug, status: doc.status, previousSlug: null };
}

export async function updatePost(id: string, input: PostInput, intent: SaveIntent): Promise<SaveResult> {
  const session = await requireAdmin(POSTS_MIN_ROLE);
  const _id = toObjectId(id);
  if (!_id) return { ok: false, error: "This post no longer exists." };
  const collection = await postsCollection();
  const current = await collection.findOne({ _id }, { projection: { status: 1, publishedAt: 1, slug: 1, authorId: 1, authorName: 1 } });
  if (!current) return { ok: false, error: "This post no longer exists." };
  if (current.status === "trash") return { ok: false, error: "Restore this post from the Trash before editing it." };

  const publishing = resolvePublishing(intent, input.publishAt, current);
  if ("error" in publishing) return { ok: false, error: publishing.error, fieldErrors: { publishAt: publishing.error } };
  const slug = await claimSlug(input.slug, _id, input.slugIsAuto);
  if ("error" in slug) return { ok: false, error: slug.error, fieldErrors: { slug: slug.error } };
  const author = input.authorId === current.authorId ? { id: current.authorId, name: current.authorName } : await resolveAuthor(input.authorId, session);

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { slugIsAuto, publishAt, authorId, ...fields } = input;
  try {
    await collection.updateOne(
      { _id },
      {
        $set: {
          ...fields,
          slug: slug.slug,
          status: publishing.status,
          visibility: publishing.status === "private" ? "private" : "public",
          authorId: author.id,
          authorName: author.name,
          publishedAt: publishing.publishedAt,
          updatedBy: `${session.name} (${session.email})`,
          updatedAt: new Date(),
        },
      },
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) return { ok: false, error: "Another post just took this URL. Choose a different one.", fieldErrors: { slug: "This URL is already used." } };
    throw error;
  }
  return { ok: true, id, slug: slug.slug, status: publishing.status, previousSlug: current.slug !== slug.slug ? current.slug : null };
}

export async function getPost(id: string): Promise<PostDetail | null> {
  await requireAdmin(POSTS_MIN_ROLE);
  const _id = toObjectId(id);
  if (!_id) return null;
  const doc = await (await postsCollection()).findOne({ _id });
  return doc ? toDetail(doc) : null;
}

function tabFilter(tab: PostListTab, now: Date): Filter<PostDocument> {
  switch (tab) {
    case "published":
      return { $or: [{ status: "published" }, { status: "scheduled", publishedAt: { $lte: now } }] };
    case "scheduled":
      return { status: "scheduled", publishedAt: { $gt: now } };
    case "draft":
    case "private":
    case "trash":
      return { status: tab };
    default:
      return { status: { $ne: "trash" } };
  }
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function listPosts({ tab = "all", q = "", sort = "newest", page = 1 }: { tab?: PostListTab; q?: string; sort?: PostSort; page?: number }): Promise<{
  items: PostListItem[];
  total: number;
  page: number;
  pages: number;
  counts: Record<PostListTab, number>;
}> {
  await requireAdmin(POSTS_MIN_ROLE);
  const collection = await postsCollection();
  const now = new Date();
  const search = q.trim().slice(0, 100);
  const searchFilter: Filter<PostDocument> = search ? { $or: [{ title: { $regex: escapeRegex(search), $options: "i" } }, { slug: { $regex: escapeRegex(slugify(search) || search), $options: "i" } }] } : {};
  const filter: Filter<PostDocument> = { $and: [tabFilter(tab, now), searchFilter] };
  const sortStage = sort === "oldest" ? { sortDate: 1 as const, _id: 1 as const } : sort === "updated" ? { updatedAt: -1 as const, _id: -1 as const } : { sortDate: -1 as const, _id: -1 as const };

  const total = await collection.countDocuments(filter);
  const pages = Math.max(1, Math.ceil(total / POSTS_PAGE_SIZE));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const docs = await collection
    .aggregate<PostDocument>([
      { $match: filter },
      { $addFields: { sortDate: { $ifNull: ["$publishedAt", "$createdAt"] } } },
      { $sort: sortStage },
      { $skip: (current - 1) * POSTS_PAGE_SIZE },
      { $limit: POSTS_PAGE_SIZE },
      { $project: { content: 0, contentText: 0, internalNotes: 0, seo: 0, gallery: 0 } },
    ])
    .toArray();

  const tabs: PostListTab[] = ["all", "published", "draft", "scheduled", "private", "trash"];
  const countValues = await Promise.all(tabs.map((t) => collection.countDocuments({ $and: [tabFilter(t, now), searchFilter] })));
  const counts = Object.fromEntries(tabs.map((t, i) => [t, countValues[i]])) as Record<PostListTab, number>;

  return {
    items: docs.map((d) => ({
      id: d._id.toHexString(),
      title: d.title,
      slug: d.slug,
      excerpt: d.excerpt,
      featuredImage: d.featuredImage,
      authorName: d.authorName,
      categories: d.categories,
      status: effectiveStatus(d, now),
      publishedAt: d.publishedAt?.toISOString() ?? null,
      updatedAt: d.updatedAt.toISOString(),
      createdAt: d.createdAt.toISOString(),
    })),
    total,
    page: current,
    pages,
    counts,
  };
}

export async function duplicatePost(id: string): Promise<SaveResult> {
  const session = await requireAdmin(POSTS_MIN_ROLE);
  const _id = toObjectId(id);
  if (!_id) return { ok: false, error: "This post no longer exists." };
  const collection = await postsCollection();
  const original = await collection.findOne({ _id });
  if (!original) return { ok: false, error: "This post no longer exists." };
  const slug = await claimSlug(`${original.slug.slice(0, 110)}-copy`, null, true);
  if ("error" in slug) return { ok: false, error: slug.error };
  const now = new Date();
  const actor = `${session.name} (${session.email})`;
  const copy: PostDocument = {
    ...original,
    _id: new ObjectId(),
    title: `${original.title} (Copy)`.slice(0, 200),
    slug: slug.slug,
    status: "draft",
    statusBeforeTrash: null,
    visibility: "public",
    publishedAt: null,
    deletedAt: null,
    isFeatured: false,
    createdBy: actor,
    updatedBy: actor,
    createdAt: now,
    updatedAt: now,
  };
  await collection.insertOne(copy);
  return { ok: true, id: copy._id.toHexString(), slug: copy.slug, status: "draft", previousSlug: null };
}

type MutationResult = { ok: true; slug: string; title: string } | { ok: false; error: string };

export async function trashPost(id: string): Promise<MutationResult> {
  const session = await requireAdmin(POSTS_MIN_ROLE);
  const _id = toObjectId(id);
  if (!_id) return { ok: false, error: "This post no longer exists." };
  const collection = await postsCollection();
  const doc = await collection.findOne({ _id }, { projection: { status: 1, slug: 1, title: 1 } });
  if (!doc) return { ok: false, error: "This post no longer exists." };
  if (doc.status === "trash") return { ok: true, slug: doc.slug, title: doc.title };
  await collection.updateOne({ _id }, { $set: { status: "trash", statusBeforeTrash: doc.status, deletedAt: new Date(), updatedAt: new Date(), updatedBy: `${session.name} (${session.email})` } });
  return { ok: true, slug: doc.slug, title: doc.title };
}

export async function restorePost(id: string): Promise<MutationResult> {
  const session = await requireAdmin(POSTS_MIN_ROLE);
  const _id = toObjectId(id);
  if (!_id) return { ok: false, error: "This post no longer exists." };
  const collection = await postsCollection();
  const doc = await collection.findOne({ _id }, { projection: { status: 1, statusBeforeTrash: 1, slug: 1, title: 1 } });
  if (!doc) return { ok: false, error: "This post no longer exists." };
  if (doc.status !== "trash") return { ok: true, slug: doc.slug, title: doc.title };
  const status = doc.statusBeforeTrash && doc.statusBeforeTrash !== "trash" ? doc.statusBeforeTrash : "draft";
  await collection.updateOne({ _id }, { $set: { status, statusBeforeTrash: null, deletedAt: null, updatedAt: new Date(), updatedBy: `${session.name} (${session.email})` } });
  return { ok: true, slug: doc.slug, title: doc.title };
}

/** Deletes for good — only posts already in the Trash. Uploaded images stay in the media library. */
export async function deletePostPermanently(id: string): Promise<MutationResult> {
  await requireAdmin(POSTS_MIN_ROLE);
  const _id = toObjectId(id);
  if (!_id) return { ok: false, error: "This post no longer exists." };
  const doc = await (await postsCollection()).findOneAndDelete({ _id, status: "trash" });
  if (!doc) return { ok: false, error: "Only posts in the Trash can be deleted permanently." };
  return { ok: true, slug: doc.slug, title: doc.title };
}

/* ------------------------------------------------------------------ */
/* Categories, tags and related posts                                  */
/* ------------------------------------------------------------------ */

export interface CategoryOption {
  slug: string;
  name: string;
  builtIn: boolean;
}

/** The built-in article categories plus categories created in the admin. */
export async function listCategories(): Promise<CategoryOption[]> {
  await requireAdmin(POSTS_MIN_ROLE);
  const custom = await (await postCategoriesCollection()).find({}).sort({ name: 1 }).limit(500).toArray();
  return [...articleCategories.map((c) => ({ slug: c.slug, name: c.name, builtIn: true })), ...custom.map((c) => ({ slug: c.slug, name: c.name, builtIn: false }))];
}

export async function createCategory(name: string): Promise<{ ok: true; category: CategoryOption } | { ok: false; error: string }> {
  const session = await requireAdmin(POSTS_MIN_ROLE);
  const clean = name.replace(/\s+/g, " ").trim().slice(0, 60);
  const slug = slugify(clean).slice(0, 60);
  if (clean.length < 2 || !slug) return { ok: false, error: "Enter a category name (at least 2 characters)." };
  const existing = articleCategories.find((c) => c.slug === slug || c.name.toLowerCase() === clean.toLowerCase());
  if (existing) return { ok: true, category: { slug: existing.slug, name: existing.name, builtIn: true } };
  const collection = await postCategoriesCollection();
  const found = await collection.findOne({ slug });
  if (found) return { ok: true, category: { slug: found.slug, name: found.name, builtIn: false } };
  try {
    await collection.insertOne({ _id: new ObjectId(), slug, name: clean, createdBy: `${session.name} (${session.email})`, createdAt: new Date() });
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
  }
  return { ok: true, category: { slug, name: clean, builtIn: false } };
}

/** Tags already used (on posts and on the original articles), for suggestions. */
export async function listTagSuggestions(): Promise<string[]> {
  await requireAdmin(POSTS_MIN_ROLE);
  const fromPosts = (await (await postsCollection()).distinct("tags", { status: { $ne: "trash" } })) as string[];
  return [...new Set([...fromPosts, ...articles.flatMap((a) => a.tags)])].sort((a, b) => a.localeCompare(b)).slice(0, 300);
}

/** Articles a post can link to as "related": the original articles and other posts. */
export async function listRelatedOptions(excludeId: string | null): Promise<{ slug: string; title: string }[]> {
  await requireAdmin(POSTS_MIN_ROLE);
  const exclude = toObjectId(excludeId);
  const docs = await (await postsCollection())
    .find({ status: { $ne: "trash" }, ...(exclude && { _id: { $ne: exclude } }) }, { projection: { slug: 1, title: 1 } })
    .sort({ updatedAt: -1 })
    .limit(300)
    .toArray();
  return [...docs.map((d) => ({ slug: d.slug, title: d.title })), ...articles.map((a) => ({ slug: a.slug, title: a.title }))];
}
