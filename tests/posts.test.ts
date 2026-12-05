import { MongoClient } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dropTestDatabase, setupTestDatabase } from "./support/test-env";

/**
 * Posts CMS (Website → Posts): content safety, slugs, publishing rules,
 * public visibility, uploads and permissions — against a real throwaway
 * MongoDB with the production validators.
 */

const ctx = vi.hoisted(() => ({ role: "superadmin" as "superadmin" | "admin" | "viewer" | null }));

vi.mock("@/lib/auth/session", () => {
  const session = () => (ctx.role ? { userId: ctx.role === "superadmin" ? "superadmin" : "65f000000000000000000001", role: ctx.role, email: "owner@example.com", name: "Test Owner" } : null);
  return {
    requireAdmin: async (minimum: "superadmin" | "admin" | "viewer" = "viewer") => {
      const rank = { viewer: 1, admin: 2, superadmin: 3 };
      const s = session();
      if (!s) throw Object.assign(new Error("NEXT_REDIRECT /admin/login"), { url: "/admin/login" });
      if (rank[s.role] < rank[minimum]) throw Object.assign(new Error("NEXT_REDIRECT forbidden"), { url: "/admin?notice=forbidden" });
      return s;
    },
    getAdminSession: async () => session(),
    actorLabel: (s: { name: string; email: string }) => `${s.name} (${s.email})`,
  };
});
vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn(), updateTag: vi.fn(), refresh: vi.fn() }));

const { uri, dbName } = setupTestDatabase();
const { setupDatabase } = await import("../db/schema.mjs");
const content = await import("@/lib/post-content");
const options = await import("@/lib/post-options");
const { analyzeSeo } = await import("@/lib/post-seo");
const media = await import("@/lib/server/media");
const actions = await import("@/lib/actions/posts");
const posts = await import("@/lib/server/posts");
const publicPosts = await import("@/lib/server/public-posts");
const uploadRoute = await import("@/app/admin/media/route");
const mediaRoute = await import("@/app/media/[key]/[name]/route");
const { articles } = await import("@/data/articles");
const { closeMongo } = await import("@/lib/server/mongodb");
const nextCache = await import("next/cache");

let raw: MongoClient;
beforeAll(async () => {
  raw = await new MongoClient(uri).connect();
  await setupDatabase(raw.db(dbName));
});
afterAll(async () => {
  await closeMongo();
  await raw.close();
  await dropTestDatabase(uri, dbName);
});
beforeEach(() => {
  ctx.role = "superadmin";
});

const doc = (...nodes: unknown[]) => ({ type: "doc", content: nodes });
const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

function payload(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    title: "How AI Answers Customers Faster",
    slug: "",
    slugTouched: false,
    excerpt: "A short summary of the article.",
    content: doc({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Why speed matters" }] }, p(`AI lead response helps. ${words(300)}`)),
    featuredImage: null,
    gallery: [],
    categories: ["automation"],
    tags: ["AI", "Leads"],
    authorId: "superadmin",
    postFormat: "standard",
    formatUrl: "",
    allowComments: false,
    allowTrackbacks: false,
    isFeatured: false,
    internalNotes: "secret plan",
    relatedSlugs: [],
    seo: { title: "", description: "", focusKeyword: "ai lead response", additionalKeywords: [], canonicalUrl: "", robotsIndex: true, robotsFollow: true, ogTitle: "", ogDescription: "", ogImage: "", twitterTitle: "", twitterDescription: "", twitterImage: "" },
    publishAt: "",
    ...overrides,
  });
}

async function create(intent: "draft" | "publish" | "schedule" | "private", overrides: Record<string, unknown> = {}) {
  const result = await actions.savePostAction(null, intent, payload(overrides));
  if (!result.ok) throw new Error(`${result.error} ${JSON.stringify(result.fieldErrors)}`);
  return result;
}

/* ------------------------------------------------------------------ */

describe("content safety", () => {
  it("keeps allowed formatting and drops anything unsafe", () => {
    const dirty = doc(
      { type: "paragraph", content: [{ type: "text", text: "Hello", marks: [{ type: "bold" }, { type: "link", attrs: { href: "javascript:alert(1)" } }, { type: "evil" }] }] },
      { type: "script", content: [{ type: "text", text: "alert(1)" }] },
      { type: "paragraph", content: [{ type: "text", text: "Docs", marks: [{ type: "link", attrs: { href: "https://example.com/a", onclick: "x" } }] }] },
      { type: "figure", attrs: { src: "data:image/png;base64,AAAA", alt: "x" } },
      { type: "figure", attrs: { src: "/media/abcdefghijklmnop/photo.webp", alt: "A photo", caption: "Caption", onload: "x", width: 800, height: 600 } },
      { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Big" }] },
    );
    const clean = content.sanitizePostContent(dirty)!;
    expect(clean.content).toHaveLength(4);
    expect(clean.content[0].content?.[0].marks).toEqual([{ type: "bold" }]);
    expect(clean.content[1].content?.[0].marks).toEqual([{ type: "link", attrs: { href: "https://example.com/a", target: "_blank" } }]);
    expect(clean.content[2]).toEqual({ type: "figure", attrs: { src: "/media/abcdefghijklmnop/photo.webp", alt: "A photo", caption: "Caption", width: 800, height: 600 } });
    expect(clean.content[3].attrs).toEqual({ level: 2 });
    expect(JSON.stringify(clean)).not.toMatch(/script|javascript|onclick|onload|data:/);
    expect(content.sanitizePostContent({ type: "html", content: "<b>" })).toBeNull();
  });

  it("extracts text and unique heading anchors", () => {
    const d = content.sanitizePostContent(doc({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Pricing" }] }, p("One two three"), { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Pricing" }] }))!;
    expect(content.contentToText(d)).toBe("Pricing\nOne two three\nPricing");
    expect(content.headingAnchors(d).map((h) => h.id)).toEqual(["pricing", "pricing-2"]);
  });

  it("slugs, reading time and link rules", () => {
    expect(options.slugify("  Héllo, World & AI!  ")).toBe("hello-world-and-ai");
    expect(options.isValidSlug("my-post-2")).toBe(true);
    expect(options.isValidSlug("My Post")).toBe(false);
    expect(options.readingTimeFromText(words(450))).toBe(2);
    expect(content.safeHref("mailto:a@b.co")).toBe("mailto:a@b.co");
    expect(content.safeHref("//evil.example")).toBeNull();
    expect(content.safeImageSrc("http://insecure.example/a.png")).toBeNull();
  });

  it("SEO analysis gives useful checks", () => {
    const result = analyzeSeo({ title: "AI lead response for plumbers", seoTitle: "", seoDescription: "", excerpt: "How ai lead response wins more jobs for small businesses.", focusKeyword: "ai lead response", slug: "ai-lead-response-for-plumbers", contentText: `ai lead response ai lead response ${words(700)}`, hasFeaturedImage: true });
    expect(result.checks.find((c) => c.id === "keyword-title")?.status).toBe("good");
    expect(result.checks.find((c) => c.id === "keyword-url")?.status).toBe("good");
    expect(result.checks.find((c) => c.id === "content-length")?.status).toBe("good");
    expect(result.score).toBeGreaterThan(60);
  });
});

/* ------------------------------------------------------------------ */

// 1×1 PNG and a tiny GIF header.
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
const GIF = Uint8Array.from(Buffer.concat([Buffer.from("GIF89a"), Buffer.from([0x20, 0x00, 0x10, 0x00]), Buffer.alloc(20)]));

describe("image uploads", () => {
  it("detects real image types and sizes from the bytes", () => {
    expect(media.detectImageType(PNG)).toBe("image/png");
    expect(media.imageDimensions(PNG, "image/png")).toEqual({ width: 1, height: 1 });
    expect(media.detectImageType(GIF)).toBe("image/gif");
    expect(media.imageDimensions(GIF, "image/gif")).toEqual({ width: 32, height: 16 });
    expect(media.detectImageType(Uint8Array.from(Buffer.from("<svg onload=alert(1)></svg>....")))).toBeNull();
  });

  const upload = (body: FormData, headers: Record<string, string> = {}) => uploadRoute.POST(new Request("http://localhost:3000/admin/media", { method: "POST", body, headers: { host: "localhost:3000", ...headers } }));
  const form = (bytes: Uint8Array, name = "photo.png", type = "image/png") => {
    const fd = new FormData();
    fd.set("file", new File([new Uint8Array(bytes)], name, { type }));
    return fd;
  };

  it("rejects unauthenticated, read-only, cross-site and fake uploads", async () => {
    ctx.role = null;
    expect((await upload(form(PNG))).status).toBe(401);
    ctx.role = "viewer";
    expect((await upload(form(PNG))).status).toBe(403);
    ctx.role = "admin";
    expect((await upload(form(PNG), { origin: "https://evil.example" })).status).toBe(403);
    const fake = await upload(form(Uint8Array.from(Buffer.from("<?php system($_GET['c']); ?> pretending to be png")), "shell.png"));
    expect(fake.status).toBe(400);
    expect((await fake.json()).error).toMatch(/Only JPG, PNG, WebP, AVIF or GIF/);
    expect((await upload(form(new Uint8Array(4 * 1024 * 1024 + 10).fill(1)))).status).toBe(413);
  });

  it("stores a valid image in GridFS and serves it back", async () => {
    const res = await upload(form(PNG, "My Photo.PNG"), { origin: "http://localhost:3000" });
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.url).toMatch(/^\/media\/[A-Za-z0-9_-]{16}\/my-photo\.png$/);
    expect(data).toMatchObject({ width: 1, height: 1, contentType: "image/png" });

    const [, , key, name] = data.url.split("/");
    const served = await mediaRoute.GET(new Request(`http://localhost:3000${data.url}`), { params: Promise.resolve({ key, name }) } as never);
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/png");
    expect(served.headers.get("cache-control")).toContain("immutable");
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(PNG);
    const missing = await mediaRoute.GET(new Request("http://localhost:3000/media/x"), { params: Promise.resolve({ key: "AAAAAAAAAAAAAAAA", name: "x.png" }) } as never);
    expect(missing.status).toBe(404);
  });
});

/* ------------------------------------------------------------------ */

describe("creating and publishing posts", () => {
  it("saves a draft with a generated slug, sanitised content and reading time; drafts stay private", async () => {
    const result = await create("draft", {
      content: doc(p(words(500)), { type: "paragraph", content: [{ type: "text", text: "click", marks: [{ type: "link", attrs: { href: "javascript:steal()" } }] }] }, { type: "iframe", attrs: { src: "https://evil" } }),
    });
    expect(result).toMatchObject({ status: "draft", slug: "how-ai-answers-customers-faster", message: "Draft saved." });
    const saved = (await raw.db(dbName).collection("posts").findOne({ slug: result.slug }))!;
    expect(saved.readingTime).toBe(2);
    expect(JSON.stringify(saved.content)).not.toMatch(/javascript|iframe/);
    expect(saved.publishedAt).toBeNull();
    expect(saved.authorId).toBe("superadmin");
    expect(saved.authorName).toBe(process.env.ADMIN_NAME?.trim() || "Super admin");
    expect(await publicPosts.getPublishedPostBySlug(result.slug)).toBeNull();
    expect(nextCache.updateTag).toHaveBeenCalledWith(`post-${result.slug}`);
  });

  it("offers Hannah first as the author and saves her name on the post", async () => {
    const authors = await posts.listAuthors();
    expect(authors[0]).toEqual({ id: "hannah", name: "Hannah" });
    expect(authors.some((a) => a.id === "superadmin")).toBe(true);
    const result = await create("publish", { title: "Written As Hannah", authorId: "hannah" });
    const saved = (await raw.db(dbName).collection("posts").findOne({ slug: result.slug }))!;
    expect(saved).toMatchObject({ authorId: "hannah", authorName: "Hannah" });
    expect((await publicPosts.getPublishedPostBySlug(result.slug))?.authorName).toBe("Hannah");
  });

  it("publishes: visible publicly, without internal notes", async () => {
    const result = await create("publish", { title: "Published Post One", tags: ["AI"] });
    expect(result.status).toBe("published");
    const pub = await publicPosts.getPublishedPostBySlug(result.slug);
    expect(pub?.title).toBe("Published Post One");
    expect(JSON.stringify(pub)).not.toContain("secret plan");
    expect((await publicPosts.getPublishedPosts()).some((x) => x.slug === result.slug)).toBe(true);
  });

  it("schedules: hidden until the time, then visible without a background job", async () => {
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const result = await create("schedule", { title: "Scheduled Post", publishAt: future });
    expect(result.status).toBe("scheduled");
    expect(await publicPosts.getPublishedPostBySlug(result.slug)).toBeNull();
    expect((await publicPosts.getPublishedPosts()).some((x) => x.slug === result.slug)).toBe(false);
    // Time passes: move the publish moment into the past.
    await raw.db(dbName).collection("posts").updateOne({ slug: result.slug }, { $set: { publishedAt: new Date(Date.now() - 1000) } });
    expect((await publicPosts.getPublishedPostBySlug(result.slug))?.title).toBe("Scheduled Post");
    const list = await posts.listPosts({ tab: "published" });
    expect(list.items.find((i) => i.slug === result.slug)?.status).toBe("published");
  });

  it("refuses to schedule in the past; publishing with a future date schedules", async () => {
    const past = await actions.savePostAction(null, "schedule", payload({ title: "Past schedule", publishAt: new Date(Date.now() - 60_000).toISOString() }));
    expect(past.ok).toBe(false);
    if (!past.ok) expect(past.fieldErrors?.publishAt).toMatch(/future/);
    const auto = await create("publish", { title: "Future publish", publishAt: new Date(Date.now() + 3_600_000).toISOString() });
    expect(auto.status).toBe("scheduled");
  });

  it("private posts never appear publicly", async () => {
    const result = await create("private", { title: "Private Note" });
    expect(result.status).toBe("private");
    expect(await publicPosts.getPublishedPostBySlug(result.slug)).toBeNull();
  });

  it("validates fields and slug rules", async () => {
    const bad = await actions.savePostAction(null, "draft", payload({ title: "", slug: "Bad Slug!", slugTouched: true, categories: ["not-a-category"], seo: { canonicalUrl: "javascript:x", ogImage: "data:x" }, formatUrl: "ftp://x" }));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.fieldErrors ?? {}).sort()).toEqual(["canonicalUrl", "categories", "formatUrl", "ogImage", "slug", "title"]);

    // URLs of file-based articles are reserved (there are none since the demo articles were removed).
    for (const article of articles.slice(0, 1)) {
      const reserved = await actions.savePostAction(null, "draft", payload({ title: "Clash", slug: article.slug, slugTouched: true }));
      expect(reserved.ok === false && reserved.fieldErrors?.slug).toMatch(/existing article/);
    }

    await create("draft", { title: "Unique Title", slug: "unique-title", slugTouched: true });
    const taken = await actions.savePostAction(null, "draft", payload({ title: "Another", slug: "unique-title", slugTouched: true }));
    expect(taken.ok === false && taken.fieldErrors?.slug).toMatch(/already uses/);
    const auto = await create("draft", { title: "Unique Title" });
    expect(auto.slug).toBe("unique-title-2");
  });

  it("updates keep the id and creation date; slug changes are tracked", async () => {
    const created = await create("publish", { title: "Original Title" });
    const before = (await raw.db(dbName).collection("posts").findOne({ slug: created.slug }))!;
    const updated = await actions.savePostAction(created.id, "update", payload({ title: "New Title", slug: "new-title", slugTouched: true, excerpt: "Changed" }));
    expect(updated).toMatchObject({ ok: true, id: created.id, slug: "new-title", status: "published", message: "Post updated." });
    const after = (await raw.db(dbName).collection("posts").findOne({ _id: before._id }))!;
    expect(after.createdAt).toEqual(before.createdAt);
    expect(after.updatedAt.getTime()).toBeGreaterThan(before.updatedAt.getTime() - 1);
    expect(after.excerpt).toBe("Changed");
    expect(nextCache.updateTag).toHaveBeenCalledWith(`post-${created.slug}`); // old URL refreshed too
    expect(await publicPosts.getPublishedPostBySlug(created.slug)).toBeNull();
    expect(await raw.db(dbName).collection("posts").countDocuments({ title: { $in: ["Original Title", "New Title"] } })).toBe(1);
  });
});

describe("trash, restore, delete, duplicate", () => {
  it("moves to Trash (hidden), restores the previous status, deletes only from Trash", async () => {
    const created = await create("publish", { title: "Trash Me" });
    expect((await actions.deletePostAction(created.id)).error).toMatch(/Only posts in the Trash/);
    expect((await actions.trashPostAction(created.id)).ok).toBe(true);
    expect(await publicPosts.getPublishedPostBySlug(created.slug)).toBeNull();
    expect((await actions.savePostAction(created.id, "update", payload({ title: "Edit in trash" }))).ok).toBe(false);
    expect((await actions.restorePostAction(created.id)).ok).toBe(true);
    expect((await publicPosts.getPublishedPostBySlug(created.slug))?.title).toBe("Trash Me");
    await actions.trashPostAction(created.id);
    expect((await actions.deletePostAction(created.id)).ok).toBe(true);
    expect(await raw.db(dbName).collection("posts").countDocuments({ slug: created.slug })).toBe(0);
  });

  it("duplicates as a new draft with a free slug", async () => {
    const created = await create("publish", { title: "Duplicate Source", isFeatured: true });
    const copy = await actions.duplicatePostAction(created.id);
    expect(copy.ok).toBe(true);
    const doc2 = (await raw.db(dbName).collection("posts").findOne({ slug: `${created.slug}-copy` }))!;
    expect(doc2).toMatchObject({ status: "draft", title: "Duplicate Source (Copy)", isFeatured: false, publishedAt: null });
  });
});

describe("listing, search and categories", () => {
  it("filters by tab, searches title and slug, sorts and paginates", async () => {
    for (let i = 0; i < 23; i++) await create("draft", { title: `Bulk Draft ${String(i).padStart(2, "0")}` });
    const page1 = await posts.listPosts({ tab: "draft", sort: "newest" });
    expect(page1.items).toHaveLength(options.POSTS_PAGE_SIZE);
    expect(page1.pages).toBeGreaterThanOrEqual(2);
    const page2 = await posts.listPosts({ tab: "draft", sort: "newest", page: 2 });
    expect(page2.items.length).toBeGreaterThan(0);
    expect(page2.items[0].id).not.toBe(page1.items[0].id);
    expect((await posts.listPosts({ q: "Bulk Draft 07" })).items.map((i) => i.title)).toEqual(["Bulk Draft 07"]);
    expect((await posts.listPosts({ q: "bulk-draft-1" })).total).toBe(10);
    const oldest = await posts.listPosts({ tab: "draft", sort: "oldest" });
    expect(oldest.items[0].title).not.toMatch(/Bulk Draft 22/);
    const { counts } = await posts.listPosts({});
    expect(counts.draft).toBeGreaterThanOrEqual(23);
    expect(counts.all).toBe(counts.published + counts.draft + counts.scheduled + counts.private);
  });

  it("creates custom categories once and accepts them on posts", async () => {
    const made = await actions.createCategoryAction("Local SEO");
    expect(made).toMatchObject({ ok: true, category: { slug: "local-seo", builtIn: false } });
    expect((await actions.createCategoryAction("local seo")).ok).toBe(true);
    expect(await raw.db(dbName).collection("post_categories").countDocuments({ slug: "local-seo" })).toBe(1);
    const post = await create("publish", { title: "Local SEO Tips", categories: ["local-seo", "automation"] });
    expect((await publicPosts.getPublishedPostBySlug(post.slug))?.categories).toEqual(["local-seo", "automation"]);
    expect((await publicPosts.getCustomCategories()).map((c) => c.slug)).toContain("local-seo");
  });

  it("read-only (viewer) logins cannot manage posts", async () => {
    ctx.role = "viewer";
    await expect(actions.savePostAction(null, "draft", payload())).rejects.toThrow(/forbidden/);
    await expect(posts.listPosts({})).rejects.toThrow(/forbidden/);
  });
});
