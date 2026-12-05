import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { infoPages } from "@/data/legal";
import { CONTACT_TOPICS } from "@/lib/form-options";

/**
 * The eight core pages (About, Contact, Editorial Policy, Write for Us,
 * Advertise, Privacy, Terms, Disclaimer): finished copy, valid SEO fields and
 * internal links that all resolve.
 */

const SITE = join(process.cwd(), "src/app/(site)");
const pageExists = (href: string) => {
  const path = href.split(/[?#]/)[0];
  return path === "/" || existsSync(join(SITE, path, "page.tsx"));
};
const LINK = /\[[^\]]+\]\(([^)\s]+)\)/g;
// "[topic]" style hints inside example email subjects are intended; anything else in brackets is a leftover placeholder.
const PLACEHOLDER = /\[(?!topic\]|brand\])[^\]]+\](?!\()/;

const allText = (page: (typeof infoPages)[number]) =>
  [page.intro, ...page.sections.flatMap((s) => [s.heading, ...s.blocks.flatMap((b) => ("text" in b ? [b.text] : "items" in b ? b.items : "rows" in b ? [...b.headers, ...b.rows.flat()] : []))])];

describe("core info pages", () => {
  it("cover the six data-driven pages with finished copy and SEO fields", () => {
    expect(infoPages.map((p) => p.slug).sort()).toEqual(["advertise", "disclaimer", "editorial-policy", "privacy-policy", "terms", "write-for-us"]);
    for (const page of infoPages) {
      expect(pageExists(`/${page.slug}`), page.slug).toBe(true);
      expect(page.requiresLegalReview, page.slug).toBe(false);
      expect(page.metaTitle.length, page.slug).toBeLessThanOrEqual(70);
      expect(page.description.length, page.slug).toBeLessThanOrEqual(170);
      expect(new Set(page.sections.map((s) => s.id)).size, page.slug).toBe(page.sections.length);
      for (const text of allText(page)) expect(text, `${page.slug}: ${text}`).not.toMatch(PLACEHOLDER);
    }
  });

  it("every internal link in the copy points to a page that exists", () => {
    for (const page of infoPages) {
      for (const text of allText(page)) {
        for (const [, href] of text.matchAll(LINK)) {
          if (href.startsWith("/")) expect(pageExists(href), `${page.slug} → ${href}`).toBe(true);
          else expect(href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("https://"), href).toBe(true);
        }
      }
    }
  });

  it("About and Contact use the new SEO titles and Contact offers the topics the copy refers to", () => {
    const about = readFileSync(join(SITE, "about/page.tsx"), "utf8");
    const contact = readFileSync(join(SITE, "contact/page.tsx"), "utf8");
    expect(about).toContain("About WebAIAutomation | AI Tools, Guides & Automation");
    expect(contact).toContain("Contact WebAIAutomation | Support, Guest Posts & Partnerships");
    const labels = CONTACT_TOPICS.map((t) => t.label);
    expect(labels).toEqual(expect.arrayContaining(["Guest post pitch", "Privacy request"]));
  });
});
