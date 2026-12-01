import { MongoClient } from "mongodb";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { dropTestDatabase, setupTestDatabase } from "./support/test-env";

/**
 * WordPress → Posts CMS import (scripts/import-wordpress.mjs): HTML
 * conversion, links, SEO mapping, redirects, and that imported documents pass
 * the production validator and show on the public site.
 */

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn(), updateTag: vi.fn(), refresh: vi.fn() }));

const { uri, dbName } = setupTestDatabase();
const { setupDatabase } = await import("../db/schema.mjs");
const wp = await import("../scripts/wordpress/convert.mjs");
const project = await import("../scripts/wordpress/project.mjs");
const { contentToText } = await import("@/lib/post-content");
const { articles } = await import("@/data/articles");
const { articleCategories } = await import("@/data/categories");
const publicPosts = await import("@/lib/server/public-posts");
const { closeMongo } = await import("@/lib/server/mongodb");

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

const meta = (postId: string, entries: Record<string, string>) => Object.entries(entries).map(([meta_key, meta_value], i) => ({ meta_id: String(i), post_id: postId, meta_key, meta_value }));
const term = (id: string, slug: string, name: string, taxonomy: "category" | "post_tag") => ({ term: { term_id: id, name, slug, term_group: "0" }, taxonomy: { term_taxonomy_id: id, term_id: id, taxonomy, description: "", parent: "0", count: "1" }, term_order: "0" });

function wpPost(id: string, slug: string, title: string, content: string, extra: Record<string, unknown> = {}) {
  return {
    wp_post: { ID: id, post_author: "2", post_date: "2026-09-05 06:34:03", post_date_gmt: "2026-09-05 06:34:03", post_content: content, post_title: title, post_excerpt: "", post_status: "publish", comment_status: "open", ping_status: "closed", post_password: "", post_name: slug, post_modified: "2026-09-06 08:00:00", post_modified_gmt: "2026-09-06 08:00:00", post_type: "post", guid: `https://webaiautomation.com/?p=${id}`, ...extra },
    postmeta: meta(id, { _thumbnail_id: "95", rank_math_title: "SEO Automation: Automate Website SEO", rank_math_description: "Learn how SEO automation helps.", rank_math_focus_keyword: "seo automation,website seo​", rank_math_robots: 'a:1:{i:0;s:5:"index";}', rank_math_facebook_title: " %sep%", rank_math_primary_category: "20", rank_math_seo_score: "83" }),
    terms: [term("7", "how-to-guides", "How-To Guides", "category"), term("20", "ai-tools", "AI Tools", "category"), term("30", "seo-automation", "seo automation", "post_tag"), term("31", "ai-automation", "AI Automation", "post_tag")],
  };
}

const attachment = {
  wp_post: { ID: "95", post_type: "attachment", post_status: "inherit", post_mime_type: "image/png", guid: "https://webaiautomation.com/wp-content/uploads/2026/08/seo.png", post_name: "seo" },
  postmeta: [
    { meta_id: "1", post_id: "95", meta_key: "_wp_attached_file", meta_value: "2026/08/seo.png" },
    { meta_id: "2", post_id: "95", meta_key: "_wp_attachment_image_alt", meta_value: "SEO dashboard" },
    { meta_id: "3", post_id: "95", meta_key: "_wp_attachment_metadata", meta_value: 'a:3:{s:5:"width";i:1584;s:6:"height";i:672;s:8:"filesize";i:757997;}' },
  ],
  terms: [],
};

const CONTENT = [
  "<!-- wp:paragraph -->\n<p>SEO is&nbsp;<strong>hard</strong> &amp; slow. Read <a href=\"https://webaiautomation.com/how-ai-automation-works/?utm_source=chatgpt.com\">how it works</a>, the <a href=\"https://webaiautomation.com/category/ai-tools/\">AI tools</a> list or <a href=\"https://example.com/x?a=1&amp;b=2\">this</a>.</p>\n<!-- /wp:paragraph -->",
  "<!-- wp:heading {\"level\":1} --><h1>Title inside</h1><!-- /wp:heading -->",
  "<h3>Step one</h3><h5>Small</h5>",
  "<ul><li>First <em>item</em></li><li>Second<ul><li>Nested</li></ul></li></ul>",
  "<ol start=\"3\"><li>Three</li></ol>",
  "<figure class=\"wp-block-image size-large\"><img src=\"https://webaiautomation.com/wp-content/uploads/2026/08/seo-1024x576.png\" alt=\"\" class=\"wp-image-95\"/><figcaption>The dashboard</figcaption></figure>",
  "<figure class=\"wp-block-table\"><table><thead><tr><th>Tool</th><th>Price</th></tr></thead><tbody><tr><td>A</td><td>$5</td></tr></tbody></table></figure>",
  "<blockquote class=\"wp-block-quote\"><p>Quote text</p><cite>Someone</cite></blockquote>",
  "<pre class=\"wp-block-code\"><code>npm run   build\n  done</code></pre>",
  "<p>Line one<br>Line two<br></p><p>&nbsp;</p><script>alert(1)</script><iframe src=\"https://evil.example\"></iframe>",
  "<p><a href=\"https://webaiautomation.com/contact-us/\">Contact us</a> or <a href=\"https://webaiautomation.com/ai-customer-service-automation/\">old slug</a> or <a href=\"https://webaiautomation.com/?p=618\">short link</a> <a href=\"javascript:alert(1)\">bad</a></p>",
].join("\n\n");

function exportData() {
  return {
    posts: [
      wpPost("94", "seo-automation-automate-your-websites-seo", "SEO Automation &amp; You", CONTENT),
      { ...wpPost("618", "ai-customer-service-automation-businesses", "AI Customer Service", "<p>Hello</p>"), postmeta: [...meta("618", { _wp_old_slug: "ai-customer-service-automation" })] },
      wpPost("99", "how-ai-automation-works", "How AI Automation Works", "<p>Works</p>"),
      wpPost("5", "__trashed", "Old", "<p>x</p>", { post_status: "trash" }),
    ],
    attachments: [attachment],
    taxonomies: [],
    terms: [],
  };
}

const resolveImage = (info: { key: string }) => (info.key === "att:95" ? { url: "/media/abcdefghijklmnop/seo.webp", width: 1584, height: 672 } : null);
const build = (post: unknown, index = wp.indexExport(exportData())) =>
  wp.buildPost(post, { index, categoryFor: wp.categoryResolver(project.builtInCategories()), resolveImage, author: { id: "superadmin", name: "Owner" }, importedOn: new Date("2026-12-01T00:00:00Z") });

type Node = { type: string; text?: string; attrs?: Record<string, unknown>; content?: Node[]; marks?: { type: string; attrs?: { href: string } }[] };
const all = (node: Node, out: Node[] = []): Node[] => {
  out.push(node);
  node.content?.forEach((child) => all(child, out));
  return out;
};

describe("helpers", () => {
  it("decodes entities, cleans text and reads PHP-serialized meta", () => {
    expect(wp.decodeEntities("A &amp; B&nbsp;&#8217;s &#x2014; &unknown;")).toBe("A & B ’s — &unknown;");
    expect(wp.cleanText("  droven.io trends​ ")).toBe("droven.io trends");
    expect(wp.unserializePhp('a:1:{i:0;s:5:"index";}')).toEqual(["index"]);
    expect(wp.unserializePhp('a:2:{s:5:"width";i:10;s:4:"file";s:6:"é/a.p";}')).toEqual({ width: 10, file: "é/a.p" });
    expect(wp.wpDate("2026-09-05 06:34:03", "")?.toISOString()).toBe("2026-09-05T06:34:03.000Z");
    expect(wp.rankMathText(" %sep%", "T")).toBe("");
    expect(wp.rankMathText("%title% %sep% %sitename%", "My post")).toBe("My post");
  });

  it("knows the project's original articles, built-in categories and app routes", () => {
    expect([...project.staticArticleSlugs()].sort()).toEqual(articles.map((a) => a.slug).sort());
    expect(project.builtInCategories()).toEqual(articleCategories.map((c) => ({ slug: c.slug, name: c.name })));
    const reserved = project.reservedTopLevelPaths();
    for (const name of ["blog", "tools", "about", "services", "admin", "api", "media", "widget"]) expect(reserved.has(name)).toBe(true);
  });
});

describe("content conversion", () => {
  const result = build(exportData().posts[0]);
  const nodes = all(result.doc.content as Node);
  const links = nodes.flatMap((n) => n.marks?.filter((m) => m.type === "link").map((m) => m.attrs!.href) ?? []);

  it("keeps every word, heading, list, table, quote, code block and image", () => {
    expect(result.textDifference).toBeNull();
    expect(nodes.filter((n) => n.type === "heading").map((n) => n.attrs!.level)).toEqual([2, 3, 4]);
    expect(nodes.filter((n) => n.type === "listItem")).toHaveLength(4);
    expect(nodes.find((n) => n.type === "orderedList")?.attrs).toEqual({ start: 3 });
    expect(nodes.filter((n) => n.type === "tableHeader")).toHaveLength(2);
    expect(nodes.filter((n) => n.type === "blockquote")).toHaveLength(1);
    expect(nodes.find((n) => n.type === "codeBlock")?.content?.[0].text).toBe("npm run   build\n  done");
    expect(nodes.find((n) => n.type === "figure")?.attrs).toEqual({ src: "/media/abcdefghijklmnop/seo.webp", alt: "SEO dashboard", caption: "The dashboard", width: 1584, height: 672 });
    expect(nodes.find((n) => n.text === "hard")?.marks).toEqual([{ type: "bold" }]);
    expect(contentToText(result.doc.content)).toContain("SEO is hard & slow.");
    expect(nodes.filter((n) => n.type === "hardBreak")).toHaveLength(1); // the trailing <br> is dropped
  });

  it("drops scripts, iframes, empty paragraphs and unsafe links", () => {
    const json = JSON.stringify(result.doc.content);
    expect(json).not.toMatch(/alert|evil\.example|javascript:/);
    expect(nodes.filter((n) => n.type === "paragraph" && !n.content)).toHaveLength(0);
    expect(result.notes).toEqual(expect.arrayContaining(["dropped <script>", "dropped <iframe>"]));
  });

  it("points old WordPress links at the new pages", () => {
    expect(links).toEqual([
      "/blog/how-ai-automation-works",
      "/blog?category=ai-tools",
      "https://example.com/x?a=1&b=2",
      "/contact",
      "/blog/ai-customer-service-automation-businesses",
      "/blog/ai-customer-service-automation-businesses",
    ]);
  });

  it("reports images whose files are missing and leaves them out", () => {
    const r = wp.buildPost(exportData().posts[0], { index: wp.indexExport(exportData()), categoryFor: wp.categoryResolver([]), resolveImage: () => null, author: { id: "superadmin", name: "Owner" }, importedOn: new Date() });
    expect(r.doc.featuredImage).toBeNull();
    expect(r.missingImages.map((m: { role: string; file: string }) => `${m.role}:${m.file}`)).toEqual(["content:2026/08/seo.png", "featured:2026/08/seo.png"]);
    expect(JSON.stringify(r.doc.content)).not.toContain("figure");
    expect(r.textDifference).toBeNull(); // the conversion check doesn't depend on image files
  });
});

describe("post fields", () => {
  const { doc } = build(exportData().posts[0]);

  it("maps title, dates, categories, tags and Rank Math SEO", () => {
    expect(doc.title).toBe("SEO Automation & You");
    expect(doc.slug).toBe("seo-automation-automate-your-websites-seo");
    expect(doc.publishedAt?.toISOString()).toBe("2026-09-05T06:34:03.000Z");
    expect(doc.createdAt).toEqual(doc.publishedAt);
    expect(doc.updatedAt?.toISOString()).toBe("2026-09-06T08:00:00.000Z");
    expect(doc.categories).toEqual(["ai-tools", "how-to-guides"]); // primary category first; AI Tools is built in
    expect(doc.tags).toEqual(["seo automation", "AI Automation"]);
    expect(doc.seo).toMatchObject({ title: "SEO Automation: Automate Website SEO", description: "Learn how SEO automation helps.", focusKeyword: "seo automation", additionalKeywords: ["website seo"], robotsIndex: true, robotsFollow: true, ogTitle: "" });
    expect(doc.excerpt).toBe("Learn how SEO automation helps.");
    expect(doc.featuredImage).toEqual({ url: "/media/abcdefghijklmnop/seo.webp", alt: "SEO dashboard", caption: "", width: 1584, height: 672 });
    expect(doc).toMatchObject({ status: "published", visibility: "public", authorId: "superadmin", allowComments: true, allowTrackbacks: false, createdBy: "WordPress import (post 94)", updatedBy: "WordPress import (post 94)" });
    expect(doc.internalNotes).toContain("post ID 94");
  });

  it("builds 301 redirects for every published post, its earlier slugs and ?p= links, never over app routes", () => {
    const index = wp.indexExport(exportData());
    expect(index.published).toHaveLength(3);
    const { entries, conflicts } = wp.redirectEntries(index, new Set(["how-ai-automation-works"]));
    expect(entries).toEqual([
      { id: "94", slug: "seo-automation-automate-your-websites-seo", oldSlugs: [], skipSlugPath: false },
      { id: "618", slug: "ai-customer-service-automation-businesses", oldSlugs: ["ai-customer-service-automation"], skipSlugPath: false },
      { id: "99", slug: "how-ai-automation-works", oldSlugs: [], skipSlugPath: true },
    ]);
    expect(conflicts).toEqual([{ slug: "how-ai-automation-works", paths: ["how-ai-automation-works"] }]);
  });
});

describe("database", () => {
  it("imported posts pass the posts validator and appear on the public blog, newest first", async () => {
    const db = raw.db(dbName);
    const index = wp.indexExport(exportData());
    const older = build(index.published[0], index).doc;
    const newer = { ...build(index.published[2], index).doc, publishedAt: new Date("2026-11-27T06:51:19Z"), createdAt: new Date("2026-11-27T06:51:19Z") };
    await db.collection("posts").insertMany([older, newer]);
    const { _id, ...again } = older as typeof older & { _id?: unknown };
    void _id;
    await expect(db.collection("posts").insertOne(again)).rejects.toThrow(/slug_unique/); // a second copy of a URL is refused

    const published = await publicPosts.getPublishedPosts();
    expect(published.map((p) => p.slug)).toEqual(["how-ai-automation-works", "seo-automation-automate-your-websites-seo"]);
    const post = await publicPosts.getPublishedPostBySlug("seo-automation-automate-your-websites-seo");
    expect(post?.featuredImage?.url).toBe("/media/abcdefghijklmnop/seo.webp");
    expect(post?.seo.focusKeyword).toBe("seo automation");
  });
});
