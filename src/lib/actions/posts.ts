"use server";

import { refresh, updateTag } from "next/cache";
import { actorLabel, requireAdmin } from "@/lib/auth/session";
import { contentToText, safeHref, safeImageSrc, sanitizePostContent } from "@/lib/post-content";
import { POST_FORMATS, POST_LIMITS, POSTS_MIN_ROLE, isValidSlug, normalizeTag, readingTimeFromText, slugify } from "@/lib/post-options";
import { isOneOf } from "@/lib/inquiry-options";
import { cleanText } from "@/lib/sanitize";
import { logActivity } from "@/lib/server/activity";
import { isObjectIdString } from "@/lib/server/ids";
import { logServerError } from "@/lib/server/log";
import {
  createCategory,
  createPost,
  deletePostPermanently,
  duplicatePost,
  listCategories,
  restorePost,
  trashPost,
  updatePost,
  type CategoryOption,
  type PostImage,
  type PostInput,
  type SaveIntent,
} from "@/lib/server/posts";
import type { ActionState } from "./types";

const FAILED = "Something went wrong. Please try again.";
const INTENTS: SaveIntent[] = ["draft", "publish", "schedule", "private", "update"];

export type SavePostResult = { ok: true; id: string; slug: string; status: string; message: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };

const str = (value: unknown, max: number, multiline = false) => cleanText(typeof value === "string" ? value : "", { multiline }).slice(0, max);
const bool = (value: unknown) => value === true;

function parseImage(raw: unknown): PostImage | null | false {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "object") return false;
  const image = raw as Record<string, unknown>;
  const url = safeImageSrc(image.url);
  if (!url) return false;
  const dim = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 && v <= 10_000 ? v : null);
  return { url, alt: str(image.alt, POST_LIMITS.imageAlt), caption: str(image.caption, POST_LIMITS.imageCaption), width: dim(image.width), height: dim(image.height) };
}

function parseOptionalImageUrl(value: unknown): string | null | false {
  if (typeof value !== "string" || !value.trim()) return null;
  return safeImageSrc(value) ?? false;
}

function parseAbsoluteUrl(value: unknown): string | null | false {
  if (typeof value !== "string" || !value.trim()) return null;
  const href = safeHref(value);
  return href && /^https?:\/\//i.test(href) ? href : false;
}

/** Validates everything the editor sent. Never trusts the browser. */
async function parsePostPayload(payloadJson: string): Promise<{ input?: PostInput; fieldErrors: Record<string, string> }> {
  const fieldErrors: Record<string, string> = {};
  if (typeof payloadJson !== "string" || payloadJson.length > POST_LIMITS.contentBytes + 200_000) return { fieldErrors: { content: "This post is too large to save. Split it into two posts." } };
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(payloadJson) as Record<string, unknown>;
  } catch {
    return { fieldErrors: { title: "The editor sent invalid data. Reload the page and try again." } };
  }

  const title = str(raw.title, POST_LIMITS.title);
  if (!title) fieldErrors.title = "Add a title for this post.";

  const slugTouched = bool(raw.slugTouched);
  const requestedSlug = typeof raw.slug === "string" ? raw.slug.trim().toLowerCase() : "";
  const slug = slugTouched && requestedSlug ? requestedSlug : slugify(requestedSlug || title);
  if (!slug) fieldErrors.slug = "Add a title or a URL slug.";
  else if (!isValidSlug(slug)) fieldErrors.slug = "Use only lowercase letters, numbers and hyphens, e.g. my-first-post.";

  const excerpt = str(raw.excerpt, POST_LIMITS.excerpt, true);

  const contentSize = JSON.stringify(raw.content ?? null).length;
  const content = contentSize <= POST_LIMITS.contentBytes ? sanitizePostContent(raw.content) : null;
  if (!content) fieldErrors.content = contentSize > POST_LIMITS.contentBytes ? "The article is too long to save in one post." : "The article content couldn't be read. Reload the editor and try again.";
  const contentText = content ? contentToText(content).slice(0, POST_LIMITS.contentText) : "";

  const featuredImage = parseImage(raw.featuredImage);
  if (featuredImage === false) fieldErrors.featuredImage = "The featured image is invalid. Upload it again.";
  const galleryRaw = Array.isArray(raw.gallery) ? raw.gallery.slice(0, POST_LIMITS.gallery) : [];
  const gallery = galleryRaw.map(parseImage);
  if (gallery.some((g) => g === false || g === null)) fieldErrors.gallery = "One of the gallery images is invalid. Remove it and upload it again.";

  const categoryOptions = await listCategories();
  const categories = [...new Set((Array.isArray(raw.categories) ? raw.categories : []).filter((c): c is string => typeof c === "string"))].slice(0, POST_LIMITS.categories);
  if (categories.some((c) => !categoryOptions.some((o) => o.slug === c))) fieldErrors.categories = "Choose categories from the list.";

  const seenTags = new Set<string>();
  const tags: string[] = [];
  for (const t of Array.isArray(raw.tags) ? raw.tags : []) {
    const tag = typeof t === "string" ? normalizeTag(t) : "";
    if (tag && !seenTags.has(tag.toLowerCase())) {
      seenTags.add(tag.toLowerCase());
      tags.push(tag);
    }
  }
  if (tags.length > POST_LIMITS.tags) fieldErrors.tags = `Use at most ${POST_LIMITS.tags} tags.`;

  const postFormat = typeof raw.postFormat === "string" && isOneOf(POST_FORMATS, raw.postFormat) ? raw.postFormat : "standard";
  const formatUrl = parseAbsoluteUrl(raw.formatUrl);
  if (formatUrl === false) fieldErrors.formatUrl = "Enter a full link starting with https://";

  const relatedSlugs = [...new Set((Array.isArray(raw.relatedSlugs) ? raw.relatedSlugs : []).filter((s): s is string => typeof s === "string" && isValidSlug(s)))].slice(0, POST_LIMITS.related);

  const seoRaw = raw.seo && typeof raw.seo === "object" ? (raw.seo as Record<string, unknown>) : {};
  const canonicalUrl = parseAbsoluteUrl(seoRaw.canonicalUrl);
  if (canonicalUrl === false) fieldErrors.canonicalUrl = "Enter a full URL starting with https://, or leave it empty.";
  const ogImage = parseOptionalImageUrl(seoRaw.ogImage);
  if (ogImage === false) fieldErrors.ogImage = "Upload the image or use an https:// link.";
  const twitterImage = parseOptionalImageUrl(seoRaw.twitterImage);
  if (twitterImage === false) fieldErrors.twitterImage = "Upload the image or use an https:// link.";
  const additionalKeywords = (Array.isArray(seoRaw.additionalKeywords) ? seoRaw.additionalKeywords : [])
    .map((k) => str(k, POST_LIMITS.focusKeyword))
    .filter(Boolean)
    .slice(0, POST_LIMITS.additionalKeywords);

  let publishAt: Date | null = null;
  if (typeof raw.publishAt === "string" && raw.publishAt) {
    const parsed = new Date(raw.publishAt);
    if (Number.isNaN(parsed.getTime()) || parsed.getUTCFullYear() < 2000 || parsed.getUTCFullYear() > 2100) fieldErrors.publishAt = "Choose a valid date and time.";
    else publishAt = parsed;
  }

  if (Object.keys(fieldErrors).length > 0 || !content || featuredImage === false || formatUrl === false || canonicalUrl === false || ogImage === false || twitterImage === false) {
    return { fieldErrors };
  }

  return {
    fieldErrors,
    input: {
      title,
      slug,
      slugIsAuto: !slugTouched,
      excerpt,
      content,
      contentText,
      featuredImage,
      gallery: gallery as PostImage[],
      categories,
      tags,
      authorId: str(raw.authorId, 60),
      postFormat,
      formatUrl,
      allowComments: bool(raw.allowComments),
      allowTrackbacks: bool(raw.allowTrackbacks),
      isFeatured: bool(raw.isFeatured),
      readingTime: readingTimeFromText(contentText),
      internalNotes: str(raw.internalNotes, POST_LIMITS.internalNotes, true),
      relatedSlugs,
      seo: {
        title: str(seoRaw.title, POST_LIMITS.seoTitle),
        description: str(seoRaw.description, POST_LIMITS.seoDescription, true),
        focusKeyword: str(seoRaw.focusKeyword, POST_LIMITS.focusKeyword),
        additionalKeywords,
        canonicalUrl,
        robotsIndex: seoRaw.robotsIndex !== false,
        robotsFollow: seoRaw.robotsFollow !== false,
        ogTitle: str(seoRaw.ogTitle, POST_LIMITS.seoTitle),
        ogDescription: str(seoRaw.ogDescription, POST_LIMITS.seoDescription, true),
        ogImage,
        twitterTitle: str(seoRaw.twitterTitle, POST_LIMITS.seoTitle),
        twitterDescription: str(seoRaw.twitterDescription, POST_LIMITS.seoDescription, true),
        twitterImage,
      },
      publishAt,
    },
  };
}

function refreshPublicPost(...slugs: (string | null | undefined)[]) {
  updateTag("posts");
  for (const slug of slugs) if (slug) updateTag(`post-${slug}`);
}

const SAVED_MESSAGE: Record<string, string> = {
  draft: "Draft saved.",
  published: "Post published.",
  scheduled: "Post scheduled.",
  private: "Saved as a private post.",
};

/** Create (postId = null) or update a post. `intent` decides the status (draft, publish, schedule, private or keep). */
export async function savePostAction(postId: string | null, intent: SaveIntent, payloadJson: string): Promise<SavePostResult> {
  const session = await requireAdmin(POSTS_MIN_ROLE);
  if (!INTENTS.includes(intent)) return { ok: false, error: "Unknown action." };
  if (postId !== null && !isObjectIdString(postId)) return { ok: false, error: "This post no longer exists." };
  try {
    const { input, fieldErrors } = await parsePostPayload(payloadJson);
    if (!input) return { ok: false, error: "Please check the highlighted fields.", fieldErrors };
    const result = postId ? await updatePost(postId, input, intent) : await createPost(input, intent);
    if (!result.ok) return result;
    refreshPublicPost(result.slug, result.previousSlug);
    await logActivity(actorLabel(session), postId ? "post.updated" : "post.created", `${postId ? "Updated" : "Created"} post “${input.title}” (${result.status})`, `/admin/posts/${result.id}`);
    return { ok: true, id: result.id, slug: result.slug, status: result.status, message: postId && intent === "update" ? "Post updated." : (SAVED_MESSAGE[result.status] ?? "Saved.") };
  } catch (error) {
    logServerError("[posts] save failed", error);
    return { ok: false, error: FAILED };
  }
}

export async function duplicatePostAction(postId: string): Promise<ActionState> {
  const session = await requireAdmin(POSTS_MIN_ROLE);
  if (!isObjectIdString(postId)) return { error: "This post no longer exists." };
  try {
    const result = await duplicatePost(postId);
    if (!result.ok) return { error: result.error };
    await logActivity(actorLabel(session), "post.duplicated", `Duplicated a post as a new draft (${result.slug})`, `/admin/posts/${result.id}`);
    return { ok: true, message: "Copy created as a draft.", redirectTo: `/admin/posts/${result.id}/edit` };
  } catch (error) {
    logServerError("[posts] duplicate failed", error);
    return { error: FAILED };
  }
}

async function runMutation(postId: string, run: (id: string) => ReturnType<typeof trashPost>, verb: string, message: string, redirectTo?: string): Promise<ActionState> {
  const session = await requireAdmin(POSTS_MIN_ROLE);
  if (!isObjectIdString(postId)) return { error: "This post no longer exists." };
  try {
    const result = await run(postId);
    if (!result.ok) return { error: result.error };
    refreshPublicPost(result.slug);
    await logActivity(actorLabel(session), `post.${verb}`, `${message.replace(/\.$/, "")}: “${result.title}”`, redirectTo ?? `/admin/posts/${postId}`);
    refresh();
    return { ok: true, message, ...(redirectTo && { redirectTo }) };
  } catch (error) {
    logServerError(`[posts] ${verb} failed`, error);
    return { error: FAILED };
  }
}

export async function trashPostAction(postId: string): Promise<ActionState> {
  return runMutation(postId, trashPost, "trashed", "Moved to Trash.");
}

export async function restorePostAction(postId: string): Promise<ActionState> {
  return runMutation(postId, restorePost, "restored", "Post restored.");
}

export async function deletePostAction(postId: string): Promise<ActionState> {
  return runMutation(postId, deletePostPermanently, "deleted", "Post deleted permanently.", "/admin/posts?tab=trash");
}

export async function createCategoryAction(name: string): Promise<{ ok: true; category: CategoryOption } | { ok: false; error: string }> {
  const session = await requireAdmin(POSTS_MIN_ROLE);
  try {
    const result = await createCategory(typeof name === "string" ? name : "");
    if (result.ok) {
      updateTag("post-categories");
      await logActivity(actorLabel(session), "post.category", `Category “${result.category.name}” available for posts`, "/admin/posts");
    }
    return result;
  } catch (error) {
    logServerError("[posts] create category failed", error);
    return { ok: false, error: FAILED };
  }
}
