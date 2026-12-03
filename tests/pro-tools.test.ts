import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { footerGroups, mainNav, aiAssistantNav } from "@/data/navigation";
import { aiLeadAssistantStartHref, availableProTools, comingSoonProTools, earlyAccessHref, PRO_TOOL_MONTHLY_PRICE, proTools, TOP_TOOL_BADGE } from "@/data/pro-tools";
import { BUDGET_OPTIONS, SERVICE_OPTIONS, isOneOf } from "@/lib/inquiry-options";

/**
 * Pro Tools (paid) vs Free Tools: the catalogue, prices, quote-form links
 * and navigation all agree, and every linked page exists.
 */

const SITE = join(process.cwd(), "src/app/(site)");
const pageExists = (href: string) => {
  const path = href.split(/[?#]/)[0];
  return path === "/" ? existsSync(join(SITE, "page.tsx")) : existsSync(join(SITE, path, "page.tsx"));
};
const quoteParams = (href: string) => new URL(href, "https://example.com").searchParams;

describe("pro tools catalogue", () => {
  it("has one available flagship and coming-soon previews, all at the Pro Tool price", () => {
    expect(PRO_TOOL_MONTHLY_PRICE).toBe(129);
    expect(new Set(proTools.map((t) => t.slug)).size).toBe(proTools.length);
    expect(availableProTools.map((t) => t.slug)).toEqual(["ai-lead-assistant"]);
    expect(proTools.filter((t) => t.featured).map((t) => t.slug)).toEqual(["ai-lead-assistant"]);
    expect(comingSoonProTools.length).toBeGreaterThanOrEqual(3);
    for (const tool of proTools) {
      expect(tool.monthlyPrice).toBe(PRO_TOOL_MONTHLY_PRICE);
      expect(tool.highlights.length).toBeGreaterThan(0);
      if (tool.status === "available") expect(tool.href && pageExists(tool.href)).toBe(true);
      else expect(tool.href).toBeNull();
    }
  });

  it("start and early-access buttons preselect valid quote-form options", () => {
    for (const href of [aiLeadAssistantStartHref, earlyAccessHref]) {
      expect(href.startsWith("/services?")).toBe(true);
      expect(href.endsWith("#quote")).toBe(true);
      const params = quoteParams(href);
      expect(isOneOf(SERVICE_OPTIONS, params.get("service") ?? "")).toBe(true);
      expect(isOneOf(BUDGET_OPTIONS, params.get("budget") ?? "")).toBe(true);
    }
    expect(quoteParams(aiLeadAssistantStartHref).get("service")).toBe("ai-lead-assistant");
    expect(quoteParams(earlyAccessHref).get("service")).toBe("pro-tool-early-access");
  });
});

describe("navigation", () => {
  it("separates Pro Tools, Free Tools and the directory, with the badge on the flagship", () => {
    const tools = mainNav.find((item) => item.label === "Tools");
    expect(tools?.href).toBe("/pro-tools");
    const children = tools?.children ?? [];
    expect(children.map((c) => c.href)).toEqual(["/ai-lead-assistant", "/pro-tools", "/free-ai-tools", "/tools", "/submit-tool"]);
    expect(children.find((c) => c.href === "/ai-lead-assistant")?.badge).toBe(TOP_TOOL_BADGE);
    expect(children.filter((c) => c.badge)).toHaveLength(1);
    expect(aiAssistantNav).toMatchObject({ pageHref: "/ai-lead-assistant", requestHref: aiLeadAssistantStartHref, monthlyPrice: 129 });
  });

  it("every header and footer link points to a page that exists", () => {
    const hrefs = [...mainNav.flatMap((i) => [i.href, ...(i.children ?? []).map((c) => c.href)]), ...footerGroups.flatMap((g) => g.links.map((l) => l.href))];
    expect(hrefs).toEqual(expect.arrayContaining(["/ai-lead-assistant", "/pro-tools", "/free-ai-tools", "/tools"]));
    for (const href of hrefs) {
      if (href.startsWith("/tools/category/")) continue; // dynamic segment
      expect(pageExists(href), href).toBe(true);
    }
  });
});
