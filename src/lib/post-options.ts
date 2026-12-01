/**
 * Posts CMS (Website → Posts): shared options, limits and helpers.
 * Client-safe: used by the editor and by server-side validation.
 */

export const POST_STATUSES = [
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
  { value: "scheduled", label: "Scheduled" },
  { value: "private", label: "Private" },
  { value: "trash", label: "Trash" },
] as const;
export type PostStatus = (typeof POST_STATUSES)[number]["value"];

export const POST_FORMATS = [
  { value: "standard", label: "Standard", hint: "A normal article." },
  { value: "image", label: "Image", hint: "The featured image is the star: shown large at the top." },
  { value: "gallery", label: "Gallery", hint: "The gallery is shown right after the introduction." },
  { value: "video", label: "Video", hint: "Add a YouTube or Vimeo link; it is embedded at the top." },
  { value: "quote", label: "Quote", hint: "The excerpt is shown as a large quote." },
  { value: "link", label: "Link", hint: "Add a link; a “Visit link” button is shown." },
] as const;
export type PostFormat = (typeof POST_FORMATS)[number]["value"];

export const POST_SORTS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "updated", label: "Recently updated" },
] as const;
export type PostSort = (typeof POST_SORTS)[number]["value"];

/** Who may manage posts: the super admin and team members with the "admin" role. */
export const POSTS_MIN_ROLE = "admin" as const;

export const POSTS_PAGE_SIZE = 20;

export const POST_LIMITS = {
  title: 200,
  slug: 120,
  excerpt: 500,
  /** Serialized editor JSON. */
  contentBytes: 900_000,
  contentText: 300_000,
  imageAlt: 300,
  imageCaption: 300,
  gallery: 30,
  categories: 10,
  tags: 20,
  tag: 40,
  internalNotes: 4000,
  related: 6,
  seoTitle: 200,
  seoDescription: 400,
  focusKeyword: 100,
  additionalKeywords: 10,
  url: 500,
  categoryName: 60,
} as const;

/** Guidance shown in the SEO panel (search engines truncate around these lengths). */
export const SEO_GUIDE = {
  titleMin: 30,
  titleMax: 60,
  descriptionMin: 120,
  descriptionMax: 160,
  contentWordsMin: 600,
} as const;

/** Uploads: what the server accepts. Images are resized in the browser first. */
export const IMAGE_UPLOAD = {
  maxBytes: 4 * 1024 * 1024,
  types: ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"] as string[],
  accept: "image/jpeg,image/png,image/webp,image/avif,image/gif",
  /** Longest side after the in-browser resize. */
  maxDimension: 2000,
} as const;

/** "Hello, World! Ünïcode" → "hello-world-unicode". */
export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, POST_LIMITS.slug)
    .replace(/-+$/g, "");
}

export function isValidSlug(value: string): boolean {
  return value.length > 0 && value.length <= POST_LIMITS.slug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** Minutes to read at ~225 words per minute, at least 1. */
export function readingTimeFromText(text: string): number {
  return Math.max(1, Math.round(countWords(text) / 225));
}

export function statusLabel(status: string): string {
  return POST_STATUSES.find((s) => s.value === status)?.label ?? status;
}

/** The URL of a published post on the public website. */
export function postPath(slug: string): string {
  return `/blog/${slug}`;
}

/** Normalises a tag: trimmed, single spaces, at most 40 characters. */
export function normalizeTag(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, POST_LIMITS.tag);
}
