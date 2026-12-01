/**
 * Facts about this project that the WordPress import must respect: the
 * built-in article categories, the URLs of the original file-based articles,
 * and the first path segments the app already uses.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");

/** Built-in article categories (src/data/categories.ts → articleCategories). */
export function builtInCategories() {
  const source = readFileSync(path.join(ROOT, "src/data/categories.ts"), "utf8");
  const block = source.slice(source.indexOf("export const articleCategories"), source.indexOf("export const guideCategories"));
  return [...block.matchAll(/slug:\s*"([^"]+)",\s*name:\s*"([^"]+)"/g)].map((m) => ({ slug: m[1], name: m[2] }));
}

/** Slugs of the original file-based articles (/blog/<slug> is already taken by them). */
export function staticArticleSlugs() {
  const dir = path.join(ROOT, "src/data/content");
  const slugs = new Set();
  for (const file of readdirSync(dir).filter((f) => /^articles-.*\.ts$/.test(f))) {
    for (const m of readFileSync(path.join(dir, file), "utf8").matchAll(/^ {4}slug: "([a-z0-9-]+)"/gm)) slugs.add(m[1]);
  }
  return slugs;
}

/** First path segments the app already uses (a redirect from /<slug> must never hide them). */
export function reservedTopLevelPaths() {
  const names = new Set(["api", "admin", "media", "_next", "blog"]);
  const appDir = path.join(ROOT, "src/app");
  const addDirs = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith("_")) continue;
      if (entry.name.startsWith("(")) addDirs(path.join(dir, entry.name));
      else names.add(entry.name);
    }
  };
  addDirs(appDir);
  for (const entry of readdirSync(path.join(ROOT, "public"))) names.add(entry.replace(/\.[^.]+$/, ""));
  for (const file of ["robots", "sitemap", "icon", "opengraph-image", "favicon"]) names.add(file);
  return names;
}
