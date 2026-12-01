/**
 * WordPress export → Posts CMS documents. Pure functions (no files, no
 * database), used by scripts/import-wordpress.mjs and the tests.
 *
 * - Gutenberg HTML is parsed and rebuilt as rich-text editor JSON, then run
 *   through the app's own sanitizer, so imported articles are stored exactly
 *   like posts written in the admin (no raw HTML).
 * - Links to the old WordPress URLs become /blog/<slug>; images point at the
 *   copies uploaded to GridFS (resolved by the caller).
 * - Rank Math fields map to the post's SEO fields.
 */
import { contentToText, safeHref, sanitizePostContent } from "../../src/lib/post-content.ts";
import { POST_LIMITS, isValidSlug, normalizeTag, readingTimeFromText, slugify } from "../../src/lib/post-options.ts";

export const SITE_HOST = "webaiautomation.com";
export const IMPORTER = "WordPress import";
/** Written to createdBy/updatedBy: identifies an imported post and its WordPress ID (makes re-runs safe). */
export const importerTag = (wpId) => `${IMPORTER} (post ${wpId})`;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", laquo: "«", raquo: "»", copy: "©", reg: "®", trade: "™",
  times: "×", bull: "•", middot: "·", rarr: "→", larr: "←", euro: "€", pound: "£", deg: "°", shy: "",
};

/** Decodes HTML entities (named ones used by WordPress, and numeric). Unknown names are left as written. */
export function decodeEntities(value) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** Plain one-line text: entities decoded, invisible characters removed, spaces collapsed. */
export function cleanText(value) {
  return decodeEntities(String(value ?? ""))
    .replace(/[​-‍⁠﻿]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** WordPress "YYYY-MM-DD HH:MM:SS" (GMT column) → Date. Falls back to the local column. */
export function wpDate(gmt, local) {
  for (const value of [gmt, local]) {
    if (value && !value.startsWith("0000")) {
      const date = new Date(`${value.replace(" ", "T")}Z`);
      if (!Number.isNaN(date.getTime())) return date;
    }
  }
  return null;
}

/** Minimal PHP unserialize (arrays, strings, numbers, booleans, null) for WordPress meta values. */
export function unserializePhp(input) {
  const buf = Buffer.from(String(input), "utf8");
  let i = 0;
  const until = (ch) => {
    const j = buf.indexOf(ch, i);
    if (j < 0) throw new Error("Malformed serialized value");
    const out = buf.toString("utf8", i, j);
    i = j + 1;
    return out;
  };
  const parse = () => {
    const type = String.fromCharCode(buf[i]);
    i += 2;
    switch (type) {
      case "N":
        return null;
      case "b":
        return until(";") === "1";
      case "i":
      case "d":
        return Number(until(";"));
      case "s": {
        const length = Number(until(":"));
        const out = buf.toString("utf8", i + 1, i + 1 + length);
        i += length + 3;
        return out;
      }
      case "a": {
        const count = Number(until(":"));
        i += 1;
        const object = {};
        const list = [];
        let isList = true;
        for (let k = 0; k < count; k++) {
          const key = parse();
          const value = parse();
          object[key] = value;
          list.push(value);
          if (key !== k) isList = false;
        }
        i += 1;
        return isList ? list : object;
      }
      default:
        throw new Error(`Unsupported serialized type "${type}"`);
    }
  };
  return parse();
}

function tryUnserialize(value) {
  try {
    return value ? unserializePhp(value) : null;
  } catch {
    return null;
  }
}

const metaValue = (item, key) => item.postmeta?.find((m) => m.meta_key === key)?.meta_value ?? null;
const metaValues = (item, key) => (item.postmeta ?? []).filter((m) => m.meta_key === key).map((m) => m.meta_value);

/** Cuts text at a word boundary so it fits `max` characters. */
export function truncateWords(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, "")}…`;
}

// ---------------------------------------------------------------------------
// HTML parsing (Gutenberg output is well-formed; this is a small, strict parser)
// ---------------------------------------------------------------------------

const VOID = new Set(["br", "img", "hr", "input", "meta", "link", "source", "wbr", "col", "area", "embed", "param", "track"]);
const TOKEN = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>|([^<]+)|(<)/g;
const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function parseAttrs(source) {
  const attrs = {};
  if (!source) return attrs;
  for (const m of source.matchAll(ATTR)) attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  return attrs;
}

/** HTML → a tree of { name, attrs, children } elements and { text } nodes. Comments are dropped. */
export function parseHtml(html) {
  const root = { name: "#root", attrs: {}, children: [] };
  const stack = [root];
  for (const m of html.matchAll(TOKEN)) {
    const [, close, open, attrSource, selfClosing, text, stray] = m;
    const top = stack[stack.length - 1];
    if (text !== undefined || stray !== undefined) {
      top.children.push({ text: decodeEntities(text ?? "<") });
    } else if (open) {
      const node = { name: open.toLowerCase(), attrs: parseAttrs(attrSource), children: [] };
      top.children.push(node);
      if (!VOID.has(node.name) && !selfClosing) stack.push(node);
    } else if (close) {
      const name = close.toLowerCase();
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].name === name) {
          stack.length = k;
          break;
        }
      }
    }
  }
  return root;
}

/** Visible text of an HTML fragment (used to check that nothing was lost in conversion). */
export function htmlToPlainText(html) {
  return decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
      // Inline tags join their neighbours ("<a>word</a>." stays "word."); everything else separates words.
      .replace(/<\/?(?:a|strong|b|em|i|u|s|del|strike|code|kbd|span|mark|sup|sub|abbr|small)\b[^>]*>/gi, "")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[​-‍⁠﻿]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------------------------------------------------------------------------
// HTML tree → editor JSON
// ---------------------------------------------------------------------------

const HEADING_LEVEL = { h1: 2, h2: 2, h3: 3, h4: 4, h5: 4, h6: 4 };
const MARK_TAGS = { strong: "bold", b: "bold", em: "italic", i: "italic", u: "underline", s: "strike", del: "strike", strike: "strike", code: "code", kbd: "code" };
const WRAPPERS = new Set(["div", "section", "article", "main", "header", "footer", "aside", "center", "nav", "details", "summary", "dl", "dd", "dt"]);
const DROPPED = new Set(["script", "style", "iframe", "object", "embed", "form", "input", "button", "select", "textarea", "svg", "video", "audio", "noscript"]);

function addMark(marks, mark) {
  if (marks.some((m) => m.type === mark.type)) return marks;
  return [...marks, mark];
}

function text(value, marks) {
  // The code mark can't be combined with other formatting in the editor (links aside).
  const kept = marks.some((m) => m.type === "code") ? marks.filter((m) => m.type === "code" || m.type === "link") : marks;
  return kept.length ? { type: "text", text: value, marks: kept } : { type: "text", text: value };
}

/** Inline HTML → editor inline nodes; images inside the run become { figure } markers. */
function inlineSegments(nodes, marks, ctx, out) {
  for (const node of nodes) {
    if (node.text !== undefined) {
      if (node.text) out.push(text(node.text, marks));
      continue;
    }
    const name = node.name;
    if (name === "br") out.push({ type: "hardBreak" });
    else if (name === "img") out.push({ figure: ctx.figure(node.attrs, "") });
    else if (MARK_TAGS[name]) inlineSegments(node.children, addMark(marks, { type: MARK_TAGS[name] }), ctx, out);
    else if (name === "a") {
      const href = ctx.href(node.attrs.href);
      inlineSegments(node.children, href ? addMark(marks, { type: "link", attrs: { href } }) : marks, ctx, out);
    } else if (DROPPED.has(name)) ctx.note(`dropped <${name}>`);
    else inlineSegments(node.children, marks, ctx, out); // span, mark, sup, sub, abbr, …: keep their text
  }
  return out;
}

const sameMarks = (a, b) => JSON.stringify(a.marks ?? []) === JSON.stringify(b.marks ?? []);

/** HTML whitespace rules for a run of inline nodes: collapse, trim the ends, merge equal neighbours. */
function tidyInline(nodes) {
  const out = [];
  let lastEndsWithSpace = true; // trims the start of the run and after line breaks
  for (const node of nodes) {
    if (node.type === "hardBreak") {
      const prev = out[out.length - 1];
      if (prev?.type === "text") prev.text = prev.text.replace(/ +$/, "");
      out.push(node);
      lastEndsWithSpace = true;
      continue;
    }
    let value = node.text.replace(/[ \s]+/g, " ").replace(/[​﻿]/g, "");
    if (lastEndsWithSpace) value = value.replace(/^ /, "");
    if (!value) continue;
    lastEndsWithSpace = value.endsWith(" ");
    const prev = out[out.length - 1];
    if (prev?.type === "text" && sameMarks(prev, node)) prev.text += value;
    else out.push({ ...node, text: value });
  }
  while (out.length) {
    const last = out[out.length - 1];
    if (last.type === "hardBreak") out.pop();
    else if (last.type === "text") {
      last.text = last.text.replace(/ +$/, "");
      if (last.text) break;
      out.pop();
    } else break;
  }
  while (out[0]?.type === "hardBreak") out.shift();
  return out;
}

/** Emits a text block (paragraph/heading) for an inline run, splitting out any images as figures. */
function emitTextBlocks(nodes, block, ctx, out) {
  let run = [];
  const flush = () => {
    const content = tidyInline(run);
    if (content.length) out.push({ ...block, content });
    run = [];
  };
  for (const segment of inlineSegments(nodes, [], ctx, [])) {
    if ("figure" in segment) {
      flush();
      if (segment.figure) out.push(segment.figure);
    } else run.push(segment);
  }
  flush();
}

function figureCaption(node) {
  const caption = node.children.find((c) => c.name === "figcaption");
  return caption ? cleanText(htmlTextOf(caption)) : "";
}

function htmlTextOf(node) {
  if (node.text !== undefined) return node.text;
  if (node.name === "br") return " ";
  return node.children.map(htmlTextOf).join("");
}

function findFirst(node, name) {
  for (const child of node.children ?? []) {
    if (child.name === name) return child;
    const deeper = child.children ? findFirst(child, name) : null;
    if (deeper) return deeper;
  }
  return null;
}

function listNode(node, ctx) {
  const type = node.name === "ol" ? "orderedList" : "bulletList";
  const items = [];
  for (const child of node.children) {
    if (child.name === "li") {
      const content = blocksFrom(child.children, ctx);
      if (!content.length) continue;
      if (content[0].type !== "paragraph") content.unshift({ type: "paragraph" });
      items.push({ type: "listItem", content });
    } else if (child.name === "ul" || child.name === "ol") {
      const nested = listNode(child, ctx);
      if (!nested) continue;
      if (items.length) items[items.length - 1].content.push(nested);
      else items.push({ type: "listItem", content: [{ type: "paragraph" }, nested] });
    } else if (child.text === undefined || child.text.trim()) {
      const content = blocksFrom([child], ctx);
      if (content.length) items.push({ type: "listItem", content: content[0].type === "paragraph" ? content : [{ type: "paragraph" }, ...content] });
    }
  }
  if (!items.length) return null;
  const list = { type, content: items };
  const start = Number(node.attrs.start);
  if (type === "orderedList" && Number.isInteger(start) && start > 1) list.attrs = { start };
  return list;
}

function tableNode(node, ctx) {
  const rows = [];
  const collect = (parent) => {
    for (const child of parent.children) {
      if (child.name === "tr") rows.push(child);
      else if (child.name === "thead" || child.name === "tbody" || child.name === "tfoot") collect(child);
    }
  };
  collect(node);
  const content = rows
    .map((tr) => ({
      type: "tableRow",
      content: tr.children
        .filter((c) => c.name === "td" || c.name === "th")
        .map((cell) => {
          const blocks = blocksFrom(cell.children, ctx);
          return {
            type: cell.name === "th" ? "tableHeader" : "tableCell",
            attrs: { colspan: Number(cell.attrs.colspan) || 1, rowspan: Number(cell.attrs.rowspan) || 1 },
            content: blocks.length ? blocks : [{ type: "paragraph" }],
          };
        }),
    }))
    .filter((row) => row.content.length);
  return content.length ? { type: "table", content } : null;
}

function codeBlockNode(node) {
  const value = htmlTextOf(node).replace(/^\n/, "").replace(/\s+$/, "");
  const language = (findFirst(node, "code")?.attrs.class ?? node.attrs.class ?? "").match(/language-([\w+#.-]+)/)?.[1];
  const block = { type: "codeBlock", content: value ? [{ type: "text", text: value }] : [] };
  if (language) block.attrs = { language };
  return block;
}

/** Block-level HTML → editor blocks. Loose inline content is wrapped in paragraphs. */
function blocksFrom(nodes, ctx) {
  const out = [];
  let inline = [];
  const flush = () => {
    if (inline.length) emitTextBlocks(inline, { type: "paragraph" }, ctx, out);
    inline = [];
  };
  for (const node of nodes) {
    if (node.text !== undefined) {
      inline.push(node);
      continue;
    }
    const name = node.name;
    if (name in HEADING_LEVEL) {
      flush();
      emitTextBlocks(node.children, { type: "heading", attrs: { level: HEADING_LEVEL[name] } }, ctx, out);
    } else if (name === "p" || name === "figcaption" || name === "cite" || name === "address") {
      flush();
      emitTextBlocks(node.children, { type: "paragraph" }, ctx, out);
    } else if (name === "ul" || name === "ol") {
      flush();
      const list = listNode(node, ctx);
      if (list) out.push(list);
    } else if (name === "blockquote") {
      flush();
      const content = blocksFrom(node.children, ctx);
      if (content.length) out.push({ type: "blockquote", content });
    } else if (name === "pre") {
      flush();
      out.push(codeBlockNode(node));
    } else if (name === "table") {
      flush();
      const table = tableNode(node, ctx);
      if (table) out.push(table);
    } else if (name === "figure") {
      flush();
      const img = findFirst(node, "img");
      const table = findFirst(node, "table");
      if (table) {
        const t = tableNode(table, ctx);
        if (t) out.push(t);
        const caption = node.children.find((c) => c.name === "figcaption");
        if (caption) emitTextBlocks(caption.children, { type: "paragraph" }, ctx, out);
      } else if (img) {
        const figure = ctx.figure(img.attrs, figureCaption(node));
        if (figure) out.push(figure);
      } else out.push(...blocksFrom(node.children, ctx));
    } else if (name === "img") {
      flush();
      const figure = ctx.figure(node.attrs, "");
      if (figure) out.push(figure);
    } else if (name === "hr") {
      flush();
      out.push({ type: "horizontalRule" });
    } else if (WRAPPERS.has(name)) {
      flush();
      out.push(...blocksFrom(node.children, ctx));
    } else if (DROPPED.has(name)) {
      ctx.note(`dropped <${name}>`);
    } else inline.push(node);
  }
  flush();
  return out;
}

/**
 * Converts Gutenberg HTML to a sanitised editor document.
 * ctx.figure(imgAttrs, caption) → figure node or null; ctx.href(href) → safe href or null; ctx.note(message).
 */
export function htmlToDoc(html, ctx) {
  const content = blocksFrom(parseHtml(html).children, ctx);
  return sanitizePostContent({ type: "doc", content }) ?? { type: "doc", content: [{ type: "paragraph" }] };
}

/** Word-by-word comparison of the WordPress text and the converted text. Returns null when identical. */
export function textDifference(html, doc) {
  const source = htmlToPlainText(html).split(" ").filter(Boolean);
  const converted = contentToText(doc).replace(/[​-‍⁠﻿]/g, "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const length = Math.max(source.length, converted.length);
  for (let i = 0; i < length; i++) {
    if (source[i] !== converted[i]) {
      return { index: i, sourceWords: source.length, convertedWords: converted.length, source: source.slice(Math.max(0, i - 4), i + 6).join(" "), converted: converted.slice(Math.max(0, i - 4), i + 6).join(" ") };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Export → import plan
// ---------------------------------------------------------------------------

/** Relative uploads path ("2026/08/file.png") from a wp-content/uploads URL, or null. */
export function uploadsPath(url) {
  const m = String(url ?? "").match(/\/wp-content\/uploads\/(.+?)(?:[?#].*)?$/);
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * Indexes the export: published posts, attachments, terms.
 * @param {any} data the parsed migration JSON
 */
export function indexExport(data) {
  const published = data.posts.filter((p) => p.wp_post.post_type === "post" && p.wp_post.post_status === "publish");
  const skipped = data.posts.filter((p) => !published.includes(p)).map((p) => ({ id: p.wp_post.ID, slug: p.wp_post.post_name, status: p.wp_post.post_status, title: cleanText(p.wp_post.post_title) }));
  const attachments = new Map(data.attachments.map((a) => [String(a.wp_post.ID), a]));
  const slugById = new Map(published.map((p) => [String(p.wp_post.ID), p.wp_post.post_name]));
  const slugByOldSlug = new Map();
  for (const p of published) for (const old of metaValues(p, "_wp_old_slug")) if (old && old !== p.wp_post.post_name) slugByOldSlug.set(old, p.wp_post.post_name);
  const slugs = new Set(published.map((p) => p.wp_post.post_name));
  return { published, skipped, attachments, slugById, slugByOldSlug, slugs };
}

/** Everything known about one image (featured or in-content) and where its file may be. */
export function describeAttachment(attachment, referencedUrl) {
  const attached = attachment ? metaValue(attachment, "_wp_attached_file") : null;
  const metadata = attachment ? tryUnserialize(metaValue(attachment, "_wp_attachment_metadata")) : null;
  const referenced = uploadsPath(referencedUrl);
  const guid = attachment ? uploadsPath(attachment.wp_post.guid) : null;
  const dir = (attached ?? referenced ?? "").replace(/[^/]*$/, "");
  const original = metadata?.original_image ? dir + metadata.original_image : null;
  // Prefer the full-size file (WordPress resized copies are smaller); fall back to the copy the article used.
  const candidates = [...new Set([attached, guid, original, referenced].filter(Boolean))];
  const key = attachment ? `att:${attachment.wp_post.ID}` : `path:${referenced}`;
  return {
    key,
    attachmentId: attachment ? String(attachment.wp_post.ID) : null,
    source: candidates[0] ?? null,
    candidates,
    alt: attachment ? cleanText(metaValue(attachment, "_wp_attachment_image_alt")) : "",
    originalBytes: typeof metadata?.filesize === "number" ? metadata.filesize : null,
  };
}

/** The post's featured image (Rank Math/WordPress `_thumbnail_id`), or null. */
export function featuredImageInfo(post, index) {
  const thumbId = metaValue(post, "_thumbnail_id");
  if (!thumbId) return null;
  const attachment = index.attachments.get(String(thumbId));
  if (attachment) return { role: "featured", ...describeAttachment(attachment, null) };
  return { role: "featured", key: `att:${thumbId}`, attachmentId: String(thumbId), source: null, candidates: [], alt: "", originalBytes: null, missingFromExport: true };
}

/** The images a post needs: its featured image and every image in its content. */
export function imagesForPost(post, index) {
  const images = [];
  const featured = featuredImageInfo(post, index);
  if (featured) images.push(featured);
  for (const m of post.wp_post.post_content.matchAll(/<img\b[^>]*>/gi)) {
    const attrs = parseAttrs(m[0].slice(4, -1));
    const id = (attrs.class ?? "").match(/wp-image-(\d+)/)?.[1];
    const attachment = id ? index.attachments.get(id) : null;
    images.push({ role: "content", ...describeAttachment(attachment, attrs.src) });
  }
  return images;
}

/** Built-in article categories (src/data/categories.ts) by slug and lower-case name. */
export function categoryResolver(builtIn) {
  return (term) => {
    const name = cleanText(term.name).slice(0, POST_LIMITS.categoryName);
    const slug = (isValidSlug(term.slug) ? term.slug : slugify(name)).slice(0, 60).replace(/-+$/, "");
    if (!slug || slug === "uncategorized") return null;
    const match = builtIn.find((c) => c.slug === slug || c.name.toLowerCase() === name.toLowerCase());
    return match ? { slug: match.slug, name: match.name, builtIn: true } : { slug, name, builtIn: false };
  };
}

/** Removes Rank Math template variables (%sep%, %title%, …); a value made only of variables becomes empty. */
export function rankMathText(value, title) {
  const replaced = cleanText(value)
    .replace(/%title%/gi, title)
    .replace(/%(sitename|sep|page|excerpt|category|currentyear|date)%/gi, " ")
    .replace(/%[a-z_]+%/gi, " ");
  return replaced.replace(/\s+/g, " ").replace(/^[\s|–—-]+|[\s|–—-]+$/g, "").trim();
}

/** Old WordPress pages linked from articles → the matching page on the new site. */
const PAGE_ALIASES = { "about-us": "/about", "contact-us": "/contact", "ai-automation": "/blog?category=ai-automation" };

/** Site-relative URL for a link in an article (old WordPress URLs → new pages). */
export function makeHrefResolver(index, categoryFor) {
  return (raw) => {
    if (!raw) return null;
    let url;
    try {
      url = new URL(raw, `https://${SITE_HOST}/`);
    } catch {
      return null;
    }
    const host = url.hostname.replace(/^www\./, "");
    if ((url.protocol === "https:" || url.protocol === "http:") && host === SITE_HOST) {
      for (const key of [...url.searchParams.keys()]) if (key.startsWith("utm_")) url.searchParams.delete(key);
      const search = url.searchParams.toString() ? `?${url.searchParams}` : "";
      const segments = url.pathname.split("/").filter(Boolean);
      const p = url.searchParams.get("p");
      if (segments.length === 0 && p && index.slugById.has(p)) return `/blog/${index.slugById.get(p)}${url.hash}`;
      if (segments.length === 1) {
        const slug = index.slugs.has(segments[0]) ? segments[0] : index.slugByOldSlug.get(segments[0]);
        if (slug) return `/blog/${slug}${url.hash}`;
      }
      if (segments[0] === "category" && segments[1]) {
        const category = categoryFor({ slug: segments[segments.length - 1], name: segments[segments.length - 1] });
        return category ? `/blog?category=${category.slug}` : "/blog";
      }
      if (segments[0] === "tag" || segments[0] === "author") return "/blog";
      if (segments.length === 1 && PAGE_ALIASES[segments[0]]) return PAGE_ALIASES[segments[0]];
      if (segments[0] === "wp-content") return null; // links to raw upload files (image lightboxes)
      return safeHref(`/${segments.join("/")}${search}${url.hash}`);
    }
    return safeHref(url.protocol === "http:" || url.protocol === "https:" ? url.toString() : raw);
  };
}

/**
 * Builds the CMS document for one WordPress post.
 * @param post export item
 * @param ctx { index, categoryFor, resolveImage(imageInfo) → {url,width,height}|null, author: {id,name}, importedOn: Date }
 */
export function buildPost(post, ctx) {
  const wp = post.wp_post;
  const wpId = String(wp.ID);
  const notes = [];
  const missingImages = [];
  const title = cleanText(wp.post_title).slice(0, POST_LIMITS.title);
  const href = makeHrefResolver(ctx.index, ctx.categoryFor);
  const unknownLinks = new Set();

  const figure = (attrs, caption) => {
    const id = (attrs.class ?? "").match(/wp-image-(\d+)/)?.[1];
    const info = describeAttachment(id ? ctx.index.attachments.get(id) : null, attrs.src);
    const image = ctx.resolveImage(info);
    if (!image) {
      missingImages.push({ role: "content", key: info.key, file: info.source ?? attrs.src ?? "" });
      return null;
    }
    return { type: "figure", attrs: { src: image.url, alt: cleanText(attrs.alt || info.alt).slice(0, POST_LIMITS.imageAlt), caption: caption.slice(0, POST_LIMITS.imageCaption), width: image.width, height: image.height } };
  };
  const content = htmlToDoc(wp.post_content, {
    figure,
    href: (raw) => {
      const out = href(raw);
      if (out?.startsWith("/") && !/^\/(blog|$)/.test(out) && out !== "/") unknownLinks.add(out);
      return out;
    },
    note: (message) => notes.push(message),
  });
  const contentText = contentToText(content).slice(0, POST_LIMITS.contentText);
  // Conversion check, independent of which image files are available: every image kept as a placeholder.
  const placeholder = (attrs, caption) => ({ type: "figure", attrs: { src: "/media/check/image.webp", alt: "", caption, width: null, height: null } });
  const difference = textDifference(wp.post_content, htmlToDoc(wp.post_content, { figure: placeholder, href, note: () => {} }));

  // Featured image.
  let featuredImage = null;
  const thumb = featuredImageInfo(post, ctx.index);
  if (thumb) {
    const image = thumb.missingFromExport ? null : ctx.resolveImage(thumb);
    if (image) featuredImage = { url: image.url, alt: (thumb.alt || title).slice(0, POST_LIMITS.imageAlt), caption: "", width: image.width, height: image.height };
    else missingImages.push({ role: "featured", key: thumb.key, file: thumb.source ?? `attachment ${thumb.attachmentId} (not in export)` });
  }

  // Categories (primary first) and tags.
  const primary = metaValue(post, "rank_math_primary_category");
  const terms = post.terms ?? [];
  const categoryTerms = terms.filter((t) => t.taxonomy.taxonomy === "category").sort((a, b) => (String(b.term.term_id) === primary) - (String(a.term.term_id) === primary));
  const categories = [];
  const newCategories = [];
  for (const t of categoryTerms) {
    const category = ctx.categoryFor(t.term);
    if (category && !categories.includes(category.slug)) {
      categories.push(category.slug);
      if (!category.builtIn) newCategories.push(category);
    }
  }
  const tags = [];
  for (const t of terms.filter((x) => x.taxonomy.taxonomy === "post_tag")) {
    const tag = normalizeTag(cleanText(t.term.name));
    if (tag && !tags.some((x) => x.toLowerCase() === tag.toLowerCase())) tags.push(tag);
  }

  // Rank Math SEO.
  const seoTitle = rankMathText(metaValue(post, "rank_math_title"), title).slice(0, POST_LIMITS.seoTitle);
  const seoDescription = rankMathText(metaValue(post, "rank_math_description"), title).slice(0, POST_LIMITS.seoDescription);
  const keywords = cleanText(metaValue(post, "rank_math_focus_keyword")).split(",").map((k) => k.trim().slice(0, POST_LIMITS.focusKeyword)).filter(Boolean);
  const robots = tryUnserialize(metaValue(post, "rank_math_robots"));
  const robotList = Array.isArray(robots) ? robots.map(String) : Object.values(robots ?? {}).map(String);
  const canonical = cleanText(metaValue(post, "rank_math_canonical_url"));

  const excerptSource = cleanText(wp.post_excerpt) || seoDescription || contentText.split("\n").find((line) => line.trim().length > 40) || "";
  const publishedAt = wpDate(wp.post_date_gmt, wp.post_date);
  const modifiedAt = wpDate(wp.post_modified_gmt, wp.post_modified) ?? publishedAt;
  const tag = importerTag(wpId);
  const score = metaValue(post, "rank_math_seo_score");

  const doc = {
    title,
    slug: wp.post_name,
    excerpt: truncateWords(cleanText(excerptSource), 300),
    content,
    contentText,
    featuredImage,
    gallery: [],
    categories: categories.slice(0, POST_LIMITS.categories),
    tags: tags.slice(0, POST_LIMITS.tags),
    status: "published",
    statusBeforeTrash: null,
    visibility: "public",
    authorId: ctx.author.id,
    authorName: ctx.author.name,
    publishedAt,
    deletedAt: null,
    postFormat: "standard",
    formatUrl: null,
    allowComments: wp.comment_status === "open",
    allowTrackbacks: wp.ping_status === "open",
    isFeatured: false,
    readingTime: readingTimeFromText(contentText),
    internalNotes: `Imported from WordPress on ${ctx.importedOn.toISOString().slice(0, 10)} (post ID ${wpId}, original URL https://${SITE_HOST}/${wp.post_name}/${score ? `, Rank Math score ${score}` : ""}).`,
    relatedSlugs: [],
    seo: {
      title: seoTitle,
      description: seoDescription,
      focusKeyword: keywords[0] ?? "",
      additionalKeywords: keywords.slice(1, 1 + POST_LIMITS.additionalKeywords),
      canonicalUrl: canonical && safeHref(canonical) ? canonical : null,
      robotsIndex: !robotList.includes("noindex"),
      robotsFollow: !robotList.includes("nofollow"),
      ogTitle: rankMathText(metaValue(post, "rank_math_facebook_title"), title).slice(0, POST_LIMITS.seoTitle),
      ogDescription: rankMathText(metaValue(post, "rank_math_facebook_description"), title).slice(0, POST_LIMITS.seoDescription),
      ogImage: null, // Rank Math social images aren't in the export; the featured image is used.
      twitterTitle: rankMathText(metaValue(post, "rank_math_twitter_title"), title).slice(0, POST_LIMITS.seoTitle),
      twitterDescription: rankMathText(metaValue(post, "rank_math_twitter_description"), title).slice(0, POST_LIMITS.seoDescription),
      twitterImage: null,
    },
    createdBy: tag,
    updatedBy: tag,
    createdAt: publishedAt,
    updatedAt: modifiedAt,
  };

  const problems = [];
  if (!title) problems.push("missing title");
  if (!isValidSlug(doc.slug)) problems.push(`invalid slug "${doc.slug}"`);
  if (!publishedAt) problems.push("missing publish date");
  if (Buffer.byteLength(JSON.stringify(content)) > POST_LIMITS.contentBytes) problems.push("content too large for the editor");

  return { wpId, doc, notes: [...new Set(notes)], missingImages, newCategories, textDifference: difference, unknownLinks: [...unknownLinks], problems };
}

/** Old WordPress URLs for each imported post (for next.config.ts redirects). */
export function redirectEntries(index, reservedPaths) {
  const entries = [];
  const conflicts = [];
  for (const p of index.published) {
    const slug = p.wp_post.post_name;
    const old = metaValues(p, "_wp_old_slug").filter((s) => s && s !== slug && isValidSlug(s));
    const paths = [slug, ...old];
    const clash = paths.filter((s) => reservedPaths.has(s));
    if (clash.length) conflicts.push({ slug, paths: clash });
    entries.push({ id: String(p.wp_post.ID), slug, oldSlugs: old.filter((s) => !reservedPaths.has(s)), skipSlugPath: reservedPaths.has(slug) });
  }
  return { entries, conflicts };
}
