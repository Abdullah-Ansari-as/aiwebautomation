/**
 * Imports the published posts from the old WordPress site into the Posts CMS
 * (the `posts` collection; images into GridFS, like uploads from the editor).
 *
 *   npm run import:wordpress                  dry run: nothing is written, prints the report
 *   npm run import:wordpress -- --apply       import into the configured database
 *
 * Options:
 *   --file <path>            migration JSON (default ./wordpress_posts_migration_package.json)
 *   --uploads <dir>          the old site's wp-content/uploads folder, downloaded from the hosting
 *                            (contains 2026/08/…; default ./wp-uploads)
 *   --apply                  write to the database
 *   --allow-missing-images   import even when some image files are missing (those images are left out)
 *   --write-redirects        regenerate src/data/wordpress-redirects.json (old URLs → /blog/<slug>)
 *   --report <path>          also save the full report as JSON
 *
 * Safe to run again: each post is matched by its WordPress ID (createdBy
 * "WordPress import (post <ID>)"). Imported posts that were edited in the
 * admin are left alone, unrelated posts are never touched, and images already
 * uploaded are reused. Note: a post deleted permanently in the admin is
 * imported again on the next run (move it to Trash instead).
 *
 * Connection: MONGODB_URI (+ MONGODB_DB_NAME), read from .env.local by the npm script.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { GridFSBucket, MongoClient, ObjectId } from "mongodb";
import sharp from "sharp";
import { COLLECTIONS, ensureIndexes } from "../db/schema.mjs";
import { IMAGE_UPLOAD, slugify } from "../src/lib/post-options.ts";
import { IMPORTER, buildPost, categoryResolver, imagesForPost, importerTag, indexExport, redirectEntries } from "./wordpress/convert.mjs";
import { builtInCategories, reservedTopLevelPaths, staticArticleSlugs } from "./wordpress/project.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const REDIRECTS_FILE = path.join(ROOT, "src/data/wordpress-redirects.json");

const { values: args } = parseArgs({
  options: {
    file: { type: "string", default: path.join(ROOT, "wordpress_posts_migration_package.json") },
    uploads: { type: "string", default: path.join(ROOT, "wp-uploads") },
    apply: { type: "boolean", default: false },
    "allow-missing-images": { type: "boolean", default: false },
    "write-redirects": { type: "boolean", default: false },
    report: { type: "string" },
  },
});

const log = (line = "") => console.log(line);
const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const redact = (message) => String(message).replace(/(mongodb(?:\+srv)?:\/\/)[^@/\s]+@/gi, "$1***@");

// --- Images ----------------------------------------------------------------

/** The first candidate file that exists in the uploads folder (never outside it). */
function locate(info, uploadsDir) {
  if (!uploadsDir) return null;
  for (const rel of info.candidates) {
    const full = path.resolve(uploadsDir, rel);
    if (!full.startsWith(uploadsDir + path.sep)) continue;
    if (existsSync(full) && statSync(full).isFile()) return { rel, full, bytes: statSync(full).size };
  }
  return null;
}

/** Resized like editor uploads: longest side ≤ 2000 px, WebP. */
async function toWebp(file) {
  const { data, info } = await sharp(readFileSync(file), { failOn: "none" })
    .rotate()
    .resize({ width: IMAGE_UPLOAD.maxDimension, height: IMAGE_UPLOAD.maxDimension, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 86 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

async function uploadImage(db, bucket, found) {
  const source = `wordpress:${found.rel}`;
  const existing = await db.collection(COLLECTIONS.mediaFiles).findOne({ "metadata.source": source });
  if (existing?.metadata?.key) {
    return { url: `/media/${existing.metadata.key}/${existing.filename}`, width: existing.metadata.width ?? null, height: existing.metadata.height ?? null, size: existing.length, reused: true };
  }
  const { data, width, height } = await toWebp(found.full);
  const key = randomBytes(12).toString("base64url");
  const filename = `${slugify(path.basename(found.rel).replace(/\.[a-z0-9]{2,5}$/i, "")).slice(0, 60) || "image"}.webp`;
  const stream = bucket.openUploadStream(filename, { metadata: { key, contentType: "image/webp", uploadedBy: IMPORTER, width, height, source } });
  await new Promise((resolve, reject) => {
    stream.once("finish", resolve);
    stream.once("error", reject);
    stream.end(data);
  });
  return { url: `/media/${key}/${filename}`, width, height, size: data.length, reused: false };
}

// --- Main ------------------------------------------------------------------

let client = null;

async function main() {
  const startedAt = new Date();
  const data = JSON.parse(readFileSync(args.file, "utf8"));
  const index = indexExport(data);
  const uploadsDir = existsSync(args.uploads) && statSync(args.uploads).isDirectory() ? path.resolve(args.uploads) : null;
  const builtIns = builtInCategories();
  const categoryFor = categoryResolver(builtIns);
  const staticSlugs = staticArticleSlugs();
  const reservedPaths = reservedTopLevelPaths();

  log(`WordPress import — ${args.apply ? "APPLY (writes to the database)" : "DRY RUN (nothing is written)"}`);
  log(`Export: ${data.posts.length} posts → ${index.published.length} published to import; skipped ${index.skipped.length} (${index.skipped.map((s) => `${s.status}: ${s.slug || s.title || s.id}`).join(", ")})`);
  log(`Uploads folder: ${uploadsDir ?? `not found (${args.uploads}) — images can't be copied yet`}`);

  // Database (optional for a dry run).
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME || "webaiautomation";
  let db = null;
  if (uri) {
    client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000, appName: "webaiautomation-wordpress-import" });
    try {
      await client.connect();
      db = client.db(dbName);
      const host = (() => {
        try {
          return new URL(uri.replace(/^mongodb(\+srv)?:/, "http:")).hostname;
        } catch {
          return "configured host";
        }
      })();
      log(`Database: ${host} / ${dbName}`);
    } catch (error) {
      log(`Database: could not connect (${redact(error.message).slice(0, 200)})`);
      if (args.apply) throw new Error("Can't import without a database connection.");
      await client.close().catch(() => {});
      client = null;
    }
  } else {
    log("Database: MONGODB_URI not set — checking the export only");
    if (args.apply) throw new Error("Set MONGODB_URI to import.");
  }

  if (db) {
    const [info] = await db.listCollections({ name: COLLECTIONS.posts }).toArray();
    const ready = Boolean(info?.options?.validator);
    log(`Posts collection: ${ready ? "set up" : 'not set up yet — run "npm run db:setup" before importing'}`);
    if (args.apply && !ready) throw new Error('The posts collection isn\'t set up yet. Run "npm run db:setup" first, then run the import again.');
    if (args.apply) await ensureIndexes(db); // slug_unique guarantees no duplicate URLs
  }

  // Existing state in the database.
  const posts = db?.collection(COLLECTIONS.posts);
  const importedByTag = new Map();
  const slugOwner = new Map();
  if (posts) {
    for (const doc of await posts.find({ createdBy: { $regex: `^${IMPORTER} \\(post ` } }, { projection: { slug: 1, createdBy: 1, updatedBy: 1, internalNotes: 1 } }).toArray()) importedByTag.set(doc.createdBy, doc);
    for (const doc of await posts.find({ slug: { $in: [...index.slugs] } }, { projection: { slug: 1, createdBy: 1 } }).toArray()) slugOwner.set(doc.slug, doc);
  }

  // Images: what's needed, what's on disk.
  const needed = new Map();
  for (const post of index.published) {
    for (const image of imagesForPost(post, index)) {
      const entry = needed.get(image.key) ?? { ...image, posts: new Set(), roles: new Set() };
      entry.posts.add(post.wp_post.post_name);
      entry.roles.add(image.role);
      needed.set(image.key, entry);
    }
  }
  let foundCount = 0;
  let foundBytes = 0;
  const missing = [];
  for (const entry of needed.values()) {
    entry.found = entry.missingFromExport ? null : locate(entry, uploadsDir);
    if (entry.found) {
      foundCount++;
      foundBytes += entry.found.bytes;
    } else missing.push({ file: entry.source ?? `attachment ${entry.attachmentId} (not in export)`, use: [...entry.roles].join("+"), posts: [...entry.posts] });
  }
  const featuredTotal = [...needed.values()].filter((e) => e.roles.has("featured")).length;
  log("");
  log(`Images: ${needed.size} unique (featured ${featuredTotal}, in articles ${needed.size - featuredTotal}); found ${foundCount}${foundCount ? ` (${mb(foundBytes)} originals, stored as ≤2000px WebP)` : ""}; missing ${missing.length}`);

  if (args.apply && missing.length && !args["allow-missing-images"]) {
    throw new Error(`${missing.length} image files are missing. Put the uploads folder at ${args.uploads} (or pass --uploads <dir>), or run with --allow-missing-images to import without them.`);
  }

  // Upload (apply) or simulate (dry run) every image that exists.
  const resolved = new Map();
  let uploaded = 0;
  let reused = 0;
  let storedBytes = 0;
  if (args.apply && foundCount) {
    const bucket = new GridFSBucket(db, { bucketName: "media" });
    let done = 0;
    for (const entry of needed.values()) {
      if (!entry.found) continue;
      const image = await uploadImage(db, bucket, entry.found);
      resolved.set(entry.key, image);
      if (image.reused) reused++;
      else uploaded++;
      storedBytes += image.size;
      if (++done % 25 === 0) log(`  images ${done}/${foundCount}`);
    }
    log(`Images stored: ${uploaded} uploaded, ${reused} already there (${mb(storedBytes)} in the database)`);
  } else {
    for (const entry of needed.values()) if (entry.found) resolved.set(entry.key, { url: `/media/dry-run/${slugify(path.basename(entry.found.rel).replace(/\.[^.]+$/, "")) || "image"}.webp`, width: null, height: null });
  }

  // Build every post.
  const author = { id: "superadmin", name: process.env.ADMIN_NAME?.trim() || "Super admin" };
  const results = index.published.map((post) => buildPost(post, { index, categoryFor, resolveImage: (info) => resolved.get(info.key) ?? null, author, importedOn: startedAt }));

  // Decide what happens to each post.
  const plan = { create: [], update: [], unchanged: [], keptEdited: [], conflicts: [], invalid: [] };
  for (const r of results) {
    const tag = importerTag(r.wpId);
    const mine = importedByTag.get(tag);
    if (r.problems.length) plan.invalid.push({ slug: r.doc.slug, problems: r.problems });
    else if (mine) (mine.updatedBy === tag ? plan.update : plan.keptEdited).push({ r, existing: mine });
    else if (staticSlugs.has(r.doc.slug)) plan.conflicts.push({ slug: r.doc.slug, reason: "an original (file-based) article uses this URL" });
    else if (slugOwner.has(r.doc.slug)) plan.conflicts.push({ slug: r.doc.slug, reason: `a post in the CMS already uses this URL (created by ${slugOwner.get(r.doc.slug).createdBy})` });
    else plan.create.push({ r });
  }

  const newCategories = new Map();
  for (const r of results) for (const c of r.newCategories) newCategories.set(c.slug, c);
  const usedBuiltIns = [...new Set(results.flatMap((r) => r.doc.categories))].filter((slug) => builtIns.some((b) => b.slug === slug));
  const textDiffs = results.filter((r) => r.textDifference).map((r) => ({ slug: r.doc.slug, ...r.textDifference }));
  const notes = results.filter((r) => r.notes.length).map((r) => ({ slug: r.doc.slug, notes: r.notes }));
  const unknownLinks = [...new Set(results.flatMap((r) => r.unknownLinks))];
  const { entries: redirects, conflicts: redirectConflicts } = redirectEntries(index, reservedPaths);
  const sortedByDate = [...results].sort((a, b) => b.doc.publishedAt - a.doc.publishedAt);

  log("");
  log(`Posts: ${plan.create.length} new, ${plan.update.length} already imported (re-synced if unchanged in the admin), ${plan.keptEdited.length} edited in the admin (left alone), ${plan.conflicts.length} URL conflicts, ${plan.invalid.length} invalid`);
  for (const c of plan.conflicts) log(`  ✗ conflict /blog/${c.slug}: ${c.reason}`);
  for (const c of plan.invalid) log(`  ✗ invalid ${c.slug}: ${c.problems.join(", ")}`);
  log(`Dates: ${sortedByDate.at(-1)?.doc.publishedAt.toISOString().slice(0, 10)} → ${sortedByDate[0]?.doc.publishedAt.toISOString().slice(0, 10)} (newest: "${sortedByDate[0]?.doc.title}")`);
  log(`Categories: built-in ${usedBuiltIns.join(", ") || "none"}; new ${[...newCategories.values()].map((c) => `${c.name} (${c.slug})`).join(", ") || "none"}`);
  log(`Tags: ${new Set(results.flatMap((r) => r.doc.tags.map((t) => t.toLowerCase()))).size} unique`);
  log(`SEO: ${results.filter((r) => r.doc.seo.title).length} SEO titles, ${results.filter((r) => r.doc.seo.description).length} descriptions, ${results.filter((r) => r.doc.seo.focusKeyword).length} focus keywords, ${results.filter((r) => !r.doc.seo.robotsIndex).length} noindex`);
  log(`Content check: ${results.length - textDiffs.length}/${results.length} posts keep every word of the original text${textDiffs.length ? "" : " ✓"}`);
  for (const d of textDiffs.slice(0, 10)) log(`  ≠ ${d.slug} at word ${d.index}: WP "${d.source}" | new "${d.converted}"`);
  if (notes.length) log(`Notes: ${notes.map((n) => `${n.slug}: ${n.notes.join("; ")}`).join(" | ")}`);
  if (unknownLinks.length) log(`Internal links to other pages (kept as site links): ${unknownLinks.join(", ")}`);
  log(`Redirects: ${redirects.length} posts → ${redirects.reduce((n, e) => n + (e.skipSlugPath ? 0 : 1) + e.oldSlugs.length, 0)} path redirects + ${redirects.length} ?p=<id> redirects${redirectConflicts.length ? `; skipped (path used by the app): ${redirectConflicts.map((c) => c.paths.join("/")).join(", ")}` : ""}`);
  if (missing.length) {
    log("");
    log(`Missing image files (${missing.length}):`);
    for (const m of missing.slice(0, 15)) log(`  - ${m.file}  [${m.use}] ${m.posts.slice(0, 2).join(", ")}${m.posts.length > 2 ? ` +${m.posts.length - 2}` : ""}`);
    if (missing.length > 15) log(`  … and ${missing.length - 15} more${args.report ? " (full list in the report file)" : " (use --report <file> for the full list)"}`);
  }

  if (args["write-redirects"]) {
    const json = redirects.map(({ id, slug, oldSlugs, skipSlugPath }) => ({ id, slug, ...(oldSlugs.length && { oldSlugs }), ...(skipSlugPath && { skipSlugPath }) }));
    writeFileSync(REDIRECTS_FILE, `[\n${json.map((entry) => `  ${JSON.stringify(entry)}`).join(",\n")}\n]\n`);
    log(`\nWrote ${path.relative(ROOT, REDIRECTS_FILE)} (${json.length} posts)`);
  }

  // Write.
  const outcome = { created: 0, updated: 0, unchanged: 0, conflicts: plan.conflicts.length, keptEdited: plan.keptEdited.length, categoriesCreated: 0 };
  if (args.apply) {
    const categories = db.collection(COLLECTIONS.postCategories);
    for (const c of newCategories.values()) {
      const res = await categories.updateOne({ slug: c.slug }, { $setOnInsert: { _id: new ObjectId(), name: c.name, createdBy: IMPORTER, createdAt: startedAt } }, { upsert: true });
      if (res.upsertedCount) outcome.categoriesCreated++;
    }
    for (const { r } of plan.create) {
      try {
        await posts.insertOne({ _id: new ObjectId(), ...r.doc });
        outcome.created++;
      } catch (error) {
        if (error?.code === 11000) {
          outcome.conflicts++;
          log(`  ✗ conflict /blog/${r.doc.slug}: URL taken while importing`);
        } else throw new Error(`Post "${r.doc.slug}" was rejected: ${redact(error.message).slice(0, 300)}`);
      }
    }
    for (const { r, existing } of plan.update) {
      // Keep the original import note; only posts still untouched by people are updated.
      const { internalNotes, createdAt, ...fields } = r.doc;
      void internalNotes;
      void createdAt;
      const res = await posts.updateOne({ _id: existing._id, updatedBy: importerTag(r.wpId) }, { $set: fields });
      if (res.modifiedCount) outcome.updated++;
      else outcome.unchanged++;
    }
    log("");
    log(`Done: ${outcome.created} imported, ${outcome.updated} updated, ${outcome.unchanged} unchanged, ${outcome.keptEdited} left alone (edited in the admin), ${outcome.conflicts} conflicts, ${outcome.categoriesCreated} categories created.`);
    log("The website shows them after its cache refreshes (up to 1 hour) or right away after the next deploy.");
  } else {
    log("");
    log("Dry run finished — nothing was written. Add --apply to import.");
  }

  if (args.report) {
    writeFileSync(
      args.report,
      JSON.stringify(
        {
          mode: args.apply ? "apply" : "dry-run",
          at: startedAt,
          publishedInExport: index.published.length,
          skippedInExport: index.skipped,
          plan: { create: plan.create.map((x) => x.r.doc.slug), update: plan.update.map((x) => x.r.doc.slug), keptEdited: plan.keptEdited.map((x) => x.r.doc.slug), conflicts: plan.conflicts, invalid: plan.invalid },
          outcome: args.apply ? outcome : null,
          images: { unique: needed.size, found: foundCount, missing },
          categories: { builtIn: usedBuiltIns, new: [...newCategories.values()] },
          textDifferences: textDiffs,
          notes,
          unknownLinks,
          redirectConflicts,
        },
        null,
        2,
      ),
    );
    log(`Report saved: ${args.report}`);
  }

}

main()
  .catch((error) => {
    console.error(`\nImport stopped: ${redact(error?.message ?? error)}`);
    process.exitCode = 1;
  })
  .finally(() => client?.close());
