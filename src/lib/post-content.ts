/**
 * Article bodies are stored as rich-text editor (Tiptap/ProseMirror) JSON,
 * never as HTML. This module:
 *  - sanitises that JSON against a strict allowlist of nodes, marks and
 *    attributes (unknown content is dropped; links and images must use safe
 *    URLs), so nothing can smuggle scripts onto the public site;
 *  - extracts plain text (search, reading time, SEO checks) and headings
 *    (table of contents).
 * Pure functions: used by the server on save and render, and by the editor.
 */

export interface PostMark {
  type: "bold" | "italic" | "underline" | "strike" | "code" | "link";
  attrs?: { href: string; target?: "_blank" | null };
}

export interface PostNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: PostNode[];
  text?: string;
  marks?: PostMark[];
}

export interface PostDoc {
  type: "doc";
  content: PostNode[];
}

export const EMPTY_DOC: PostDoc = { type: "doc", content: [{ type: "paragraph" }] };

const BLOCKS_WITH_CONTENT = new Set(["paragraph", "heading", "bulletList", "orderedList", "listItem", "blockquote", "codeBlock", "table", "tableRow", "tableHeader", "tableCell"]);
const LEAF_BLOCKS = new Set(["horizontalRule", "hardBreak", "figure"]);
const MARKS = new Set(["bold", "italic", "underline", "strike", "code", "link"]);
const MAX_DEPTH = 24;
const MAX_TEXT = 20_000;

/** Links: web, email, phone, same-site paths and in-page anchors only. */
export function safeHref(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const href = value.trim();
  if (!href || href.length > 500 || /[\s<>"]/.test(href)) return null;
  if (href.startsWith("/") && !href.startsWith("//")) return href;
  if (href.startsWith("#")) return /^#[\w-]{1,100}$/.test(href) ? href : null;
  if (/^mailto:[^@\s]+@[^@\s]+$/i.test(href) || /^tel:\+?[\d\s().-]{5,30}$/i.test(href)) return href;
  try {
    const url = new URL(href);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Images: files uploaded to this site (/media/...) or https URLs. */
export function safeImageSrc(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const src = value.trim();
  if (!src || src.length > 500 || /[\s<>"]/.test(src)) return null;
  if (/^\/media\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/.test(src)) return src;
  try {
    const url = new URL(src);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function cleanString(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").slice(0, max) : "";
}

function positiveInt(value: unknown, max: number): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isInteger(n) && n > 0 && n <= max ? n : null;
}

function sanitizeMarks(marks: unknown): PostMark[] | undefined {
  if (!Array.isArray(marks)) return undefined;
  const out: PostMark[] = [];
  for (const raw of marks.slice(0, 6)) {
    if (!raw || typeof raw !== "object") continue;
    const type = (raw as { type?: unknown }).type;
    if (typeof type !== "string" || !MARKS.has(type) || out.some((m) => m.type === type)) continue;
    if (type === "link") {
      const href = safeHref((raw as { attrs?: { href?: unknown } }).attrs?.href);
      if (!href) continue;
      const external = /^https?:/i.test(href);
      out.push({ type: "link", attrs: { href, target: external ? "_blank" : null } });
    } else {
      out.push({ type: type as PostMark["type"] });
    }
  }
  return out.length ? out : undefined;
}

function sanitizeNode(raw: unknown, depth: number): PostNode | null {
  if (!raw || typeof raw !== "object" || depth > MAX_DEPTH) return null;
  const node = raw as PostNode;
  const type = node.type;

  if (type === "text") {
    const text = cleanString(node.text, MAX_TEXT);
    if (!text) return null;
    const marks = sanitizeMarks(node.marks);
    return marks ? { type, text, marks } : { type, text };
  }

  if (LEAF_BLOCKS.has(type)) {
    if (type !== "figure") return { type };
    const src = safeImageSrc(node.attrs?.src);
    if (!src) return null;
    return {
      type,
      attrs: {
        src,
        alt: cleanString(node.attrs?.alt, 300),
        caption: cleanString(node.attrs?.caption, 300),
        width: positiveInt(node.attrs?.width, 10_000),
        height: positiveInt(node.attrs?.height, 10_000),
      },
    };
  }

  if (!BLOCKS_WITH_CONTENT.has(type)) return null;

  const content = Array.isArray(node.content)
    ? node.content
        .slice(0, 2000)
        .map((child) => sanitizeNode(child, depth + 1))
        .filter((child): child is PostNode => child !== null)
    : [];

  const out: PostNode = { type };
  if (type === "heading") {
    const level = Number(node.attrs?.level);
    out.attrs = { level: level === 3 || level === 4 ? level : 2 };
  } else if (type === "orderedList") {
    const start = positiveInt(node.attrs?.start, 10_000);
    if (start && start !== 1) out.attrs = { start };
  } else if (type === "codeBlock") {
    const language = cleanString(node.attrs?.language, 30).replace(/[^\w+#.-]/g, "");
    if (language) out.attrs = { language };
  } else if (type === "tableCell" || type === "tableHeader") {
    const colspan = positiveInt(node.attrs?.colspan, 20);
    const rowspan = positiveInt(node.attrs?.rowspan, 50);
    out.attrs = { colspan: colspan ?? 1, rowspan: rowspan ?? 1 };
  }

  // Containers that would render nothing are dropped (paragraphs may stay empty: they keep spacing).
  if (content.length) out.content = content;
  else if (type !== "paragraph" && type !== "codeBlock") return null;
  return out;
}

/** Returns a safe document, or null if the input isn't an editor document at all. */
export function sanitizePostContent(input: unknown): PostDoc | null {
  if (!input || typeof input !== "object" || (input as PostDoc).type !== "doc" || !Array.isArray((input as PostDoc).content)) return null;
  const content = (input as PostDoc).content
    .slice(0, 5000)
    .map((child) => sanitizeNode(child, 1))
    .filter((child): child is PostNode => child !== null);
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

const BLOCK_TYPES = new Set(["paragraph", "heading", "listItem", "blockquote", "codeBlock", "tableRow", "figure", "horizontalRule"]);

/** Plain text of a document (block boundaries become line breaks). */
export function contentToText(doc: PostDoc | PostNode): string {
  const parts: string[] = [];
  const walk = (node: PostNode) => {
    if (node.type === "text" && node.text) parts.push(node.text);
    else if (node.type === "hardBreak") parts.push("\n");
    else if (node.type === "figure" && typeof node.attrs?.caption === "string" && node.attrs.caption) parts.push(node.attrs.caption);
    node.content?.forEach(walk);
    if (node.type === "tableCell" || node.type === "tableHeader") parts.push(" ");
    if (BLOCK_TYPES.has(node.type)) parts.push("\n");
  };
  walk(doc as PostNode);
  return parts
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function headingSlug(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "section"
  );
}

/**
 * Ids for every heading, in document order (unique within the article). The
 * renderer and the table of contents both use this, so anchors always match.
 */
export function headingAnchors(doc: PostDoc): { id: string; heading: string; level: number }[] {
  const used = new Map<string, number>();
  const out: { id: string; heading: string; level: number }[] = [];
  const walk = (node: PostNode) => {
    if (node.type === "heading") {
      const heading = contentToText(node).replace(/\s+/g, " ").trim();
      const base = headingSlug(heading);
      const count = used.get(base) ?? 0;
      used.set(base, count + 1);
      out.push({ id: count ? `${base}-${count + 1}` : base, heading, level: Number(node.attrs?.level) || 2 });
      return;
    }
    node.content?.forEach(walk);
  };
  walk(doc as PostNode);
  return out;
}

/** Image URLs used inside the body (to keep track of uploads in use). */
export function contentImageUrls(doc: PostDoc): string[] {
  const urls: string[] = [];
  const walk = (node: PostNode) => {
    if (node.type === "figure" && typeof node.attrs?.src === "string") urls.push(node.attrs.src);
    node.content?.forEach(walk);
  };
  walk(doc as PostNode);
  return urls;
}
