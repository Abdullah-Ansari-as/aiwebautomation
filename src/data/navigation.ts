import type { FooterGroup, NavItem } from "@/types";
import { PRO_TOOL_MONTHLY_PRICE, TOP_TOOL_BADGE, aiLeadAssistantStartHref } from "./pro-tools";

export const mainNav: NavItem[] = [
  { label: "Home", href: "/" },
  {
    // Paid (Pro) tools, free tools and the directory of other companies' AI tools.
    label: "Tools",
    href: "/pro-tools",
    children: [
      {
        label: "AI Lead Assistant",
        href: "/ai-lead-assistant",
        description: "Answers your website visitors 24/7 and sends you every lead",
        icon: "bot",
        badge: TOP_TOOL_BADGE,
      },
      {
        label: "Pro Tools",
        href: "/pro-tools",
        description: `Done-for-you AI tools for your business, from $${PRO_TOOL_MONTHLY_PRICE}/month`,
        icon: "rocket",
      },
      {
        label: "Free Tools",
        href: "/free-ai-tools",
        description: "Word counter, prompt generator and more, no sign-up",
        icon: "wand",
      },
      {
        label: "AI Tools Directory",
        href: "/tools",
        description: "Search and compare well-known AI tools",
        icon: "sparkles",
      },
      {
        label: "Submit a Tool",
        href: "/submit-tool",
        description: "Suggest a product for the directory",
        icon: "pen",
      },
    ],
  },
  { label: "AI Automation", href: "/automation" },
  { label: "Services", href: "/services" },
  {
    // How-To Guides and Technology live inside the Blog section (dropdown + tabs on each page).
    label: "Blog",
    href: "/blog",
    children: [
      { label: "All Articles", href: "/blog", description: "Insights on AI, automation and technology", icon: "pen" },
      { label: "How-To Guides", href: "/guides", description: "Step-by-step tutorials you can follow", icon: "compass" },
      { label: "Technology", href: "/technology", description: "AI, machine learning, SaaS and cloud explained", icon: "cpu" },
    ],
  },
  { label: "About Us", href: "/about" },
  { label: "Contact Us", href: "/contact" },
];

/**
 * The flagship Pro Tool, highlighted in the header and mobile menu. The
 * button opens its product page; "Start now" opens the quote form with the
 * tool preselected.
 */
export const aiAssistantNav = {
  label: "AI Lead Assistant",
  pageHref: "/ai-lead-assistant",
  requestHref: aiLeadAssistantStartHref,
  monthlyPrice: PRO_TOOL_MONTHLY_PRICE,
} as const;

/** Revenue call to action shown in the header and mobile menu. */
export const hireUsNav = { label: "Hire us", href: "/services", description: "Done-for-you automation services" } as const;

export const footerGroups: FooterGroup[] = [
  {
    title: "Tools",
    links: [
      { label: "AI Lead Assistant", href: "/ai-lead-assistant" },
      { label: "Pro Tools", href: "/pro-tools" },
      { label: "Free Tools", href: "/free-ai-tools" },
      { label: "AI Tools Directory", href: "/tools" },
      { label: "AI Writing", href: "/tools/category/ai-writing" },
      { label: "Submit a Tool", href: "/submit-tool" },
    ],
  },
  {
    title: "Learn",
    links: [
      { label: "AI Automation", href: "/automation" },
      { label: "How-To Guides", href: "/guides" },
      { label: "Technology", href: "/technology" },
      { label: "Blog", href: "/blog" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "Automation Services", href: "/services" },
      { label: "About Us", href: "/about" },
      { label: "Contact Us", href: "/contact" },
      { label: "Editorial Policy", href: "/editorial-policy" },
      { label: "Write for Us", href: "/write-for-us" },
      { label: "Advertise", href: "/advertise" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy Policy", href: "/privacy-policy" },
      { label: "Terms & Conditions", href: "/terms" },
      { label: "Disclaimer", href: "/disclaimer" },
    ],
  },
];

/** The Blog section's parts (All Articles, How-To Guides, Technology): the header dropdown and the tabs on each page. */
export const blogSections = mainNav.find((item) => item.href === "/blog")?.children ?? [];
