import type { FooterGroup, NavItem } from "@/types";
import { monthlyPlans, serviceQuoteHref } from "./services";

export const mainNav: NavItem[] = [
  { label: "Home", href: "/" },
  {
    label: "AI Tools",
    href: "/tools",
    children: [
      {
        label: "Tools Directory",
        href: "/tools",
        description: "Search and compare well-known AI tools",
        icon: "sparkles",
      },
      {
        label: "Free AI Utilities",
        href: "/free-ai-tools",
        description: "Browser-based tools you can use right now",
        icon: "wand",
      },
      {
        label: "Writing Tools",
        href: "/tools/category/ai-writing",
        description: "Draft, edit and polish content",
        icon: "pen",
      },
      {
        label: "Coding Tools",
        href: "/tools/category/ai-coding",
        description: "Assistants for developers",
        icon: "code",
      },
      {
        label: "Submit a Tool",
        href: "/submit-tool",
        description: "Suggest a product for the directory",
        icon: "rocket",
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

const aiLeadPlan = monthlyPlans.find((plan) => plan.id === "ai-lead-response");

/**
 * The flagship monthly service, highlighted in the header and mobile menu.
 * The button opens the quote form with the AI Lead Response plan preselected.
 */
export const aiAssistantNav = {
  label: "AI Lead Assistant",
  requestHref: serviceQuoteHref("ai-lead-response", aiLeadPlan?.budget),
  plansHref: "/services#monthly-plans",
  monthlyPrice: aiLeadPlan?.monthlyPrice ?? 299,
  setupFee: aiLeadPlan?.setupFee ?? 499,
} as const;

/** Revenue call to action shown in the header and mobile menu. */
export const hireUsNav = { label: "Hire us", href: "/services", description: "Done-for-you automation services" } as const;

export const footerGroups: FooterGroup[] = [
  {
    title: "AI Tools",
    links: [
      { label: "Tools Directory", href: "/tools" },
      { label: "Free AI Utilities", href: "/free-ai-tools" },
      { label: "AI Writing", href: "/tools/category/ai-writing" },
      { label: "AI Image Generation", href: "/tools/category/ai-image-generation" },
      { label: "AI Coding", href: "/tools/category/ai-coding" },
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
