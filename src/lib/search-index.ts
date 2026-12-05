import { articles } from "@/data/articles";
import { guides } from "@/data/guides";
import { tools } from "@/data/tools";
import { utilities } from "@/data/utilities";
import { toolCategories } from "@/data/categories";

export type SearchKind = "Tool" | "Utility" | "Article" | "Guide" | "Category" | "Page";

export interface SearchEntry {
  kind: SearchKind;
  title: string;
  description: string;
  href: string;
  keywords?: string;
}

const pages: SearchEntry[] = [
  { kind: "Page", title: "AI Tools Directory", description: "Search and filter AI tools", href: "/tools" },
  { kind: "Page", title: "AI Lead Assistant", description: "Pro Tool: answers website visitors 24/7 and sends you every lead", href: "/ai-lead-assistant" },
  { kind: "Page", title: "Pro Tools", description: "Done-for-you AI tools for your business", href: "/pro-tools" },
  { kind: "Page", title: "Free Tools", description: "Free browser tools, no sign-up", href: "/free-ai-tools" },
  { kind: "Page", title: "AI Automation", description: "Workflow automation resources", href: "/automation" },
  { kind: "Page", title: "Automation Services", description: "Hire us to build your automations — n8n, Make, Zapier, CRM, chatbots", href: "/services" },
  { kind: "Page", title: "How-To Guides", description: "Step-by-step tutorials", href: "/guides" },
  { kind: "Page", title: "Technology", description: "AI, ML, SaaS and cloud insights", href: "/technology" },
  { kind: "Page", title: "Blog", description: "Latest articles", href: "/blog" },
  { kind: "Page", title: "About Us", description: "AI tools, guides, automation and how we work", href: "/about" },
  { kind: "Page", title: "Contact Us", description: "Questions, guest posts, advertising, corrections and privacy requests", href: "/contact" },
  { kind: "Page", title: "Write for Us", description: "Guest post guidelines for AI, automation and technology articles", href: "/write-for-us" },
  { kind: "Page", title: "Advertise with Us", description: "Sponsored articles, featured tool placements and partnerships", href: "/advertise" },
  { kind: "Page", title: "Editorial Policy", description: "How we research, review, label and correct content", href: "/editorial-policy" },
  { kind: "Page", title: "Submit a Tool", description: "Suggest an AI tool for the directory", href: "/submit-tool" },
];

/** Compact, serialisable index used by the global ⌘K search dialog. */
export function buildSearchIndex(): SearchEntry[] {
  return [
    ...tools.map<SearchEntry>((t) => ({
      kind: "Tool",
      title: t.name,
      description: t.tagline,
      href: `/tools/${t.slug}`,
      keywords: `${t.developer} ${t.category} ${t.pricing}`,
    })),
    ...utilities.map<SearchEntry>((u) => ({
      kind: "Utility",
      title: u.name,
      description: u.shortDescription,
      href: `/free-ai-tools/${u.slug}`,
      keywords: u.group,
    })),
    ...toolCategories.map<SearchEntry>((c) => ({
      kind: "Category",
      title: c.name,
      description: c.description,
      href: `/tools/category/${c.slug}`,
    })),
    ...guides.map<SearchEntry>((g) => ({
      kind: "Guide",
      title: g.title,
      description: g.excerpt,
      href: `/guides/${g.slug}`,
      keywords: g.tags.join(" "),
    })),
    ...articles.map<SearchEntry>((a) => ({
      kind: "Article",
      title: a.title,
      description: a.excerpt,
      href: `/blog/${a.slug}`,
      keywords: a.tags.join(" "),
    })),
    ...pages,
  ];
}
