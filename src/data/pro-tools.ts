import type { IconKey } from "@/types";
import { serviceQuoteHref } from "./services";

/**
 * Pro Tools: the paid, done-for-you products (the free tools live in
 * src/data/utilities.ts). Add a new paid tool here; it then appears on
 * /pro-tools, on the home page and in the search. A "coming-soon" tool shows
 * as a preview card with an early-access link.
 */

/** Monthly price of a Pro Tool, in USD. */
export const PRO_TOOL_MONTHLY_PRICE = 129;

/** Label of the trust badge on the flagship tool. */
export const TOP_TOOL_BADGE = "Most Popular";

export interface ProTool {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  icon: IconKey;
  status: "available" | "coming-soon";
  monthlyPrice: number;
  /** Product page (available tools only). */
  href: string | null;
  /** Shows the "Most Popular" badge. */
  featured?: boolean;
  highlights: string[];
}

export const proTools: ProTool[] = [
  {
    slug: "ai-lead-assistant",
    name: "AI Lead Assistant",
    tagline: "Answers every website visitor in seconds, 24/7, and sends you each new lead.",
    description:
      "A chat assistant trained on your services, prices, service area and FAQs. It replies instantly, day and night, collects the visitor's name and phone or email, and emails you the lead with the full conversation.",
    icon: "bot",
    status: "available",
    monthlyPrice: PRO_TOOL_MONTHLY_PRICE,
    href: "/ai-lead-assistant",
    featured: true,
    highlights: ["Trained on your business", "Leads emailed instantly", "Private client portal with every lead", "Set up for you in a day"],
  },
  {
    slug: "ai-review-responder",
    name: "AI Review Responder",
    tagline: "Polite, on-brand replies to your Google reviews, ready to post.",
    description: "Drafts a reply to every new review in your tone of voice, thanks happy customers and handles complaints calmly.",
    icon: "users",
    status: "coming-soon",
    monthlyPrice: PRO_TOOL_MONTHLY_PRICE,
    href: null,
    highlights: ["Replies in your tone", "Flags unhappy customers", "Approve with one click"],
  },
  {
    slug: "ai-follow-up",
    name: "AI Follow-Up Emails",
    tagline: "Follows up with every lead until they book, so no enquiry goes cold.",
    description: "Sends friendly, personal follow-up emails to new leads over the following days, and stops as soon as they reply or book.",
    icon: "mail",
    status: "coming-soon",
    monthlyPrice: PRO_TOOL_MONTHLY_PRICE,
    href: null,
    highlights: ["Personal, not spammy", "Stops when they reply", "Works with your inbox"],
  },
  {
    slug: "ai-booking-assistant",
    name: "AI Booking Assistant",
    tagline: "Lets customers pick a time and books the appointment for you.",
    description: "Offers free slots from your calendar inside the chat, confirms the booking and sends reminders to cut no-shows.",
    icon: "target",
    status: "coming-soon",
    monthlyPrice: PRO_TOOL_MONTHLY_PRICE,
    href: null,
    highlights: ["Syncs with your calendar", "Automatic reminders", "Fewer no-shows"],
  },
];

export const availableProTools = proTools.filter((t) => t.status === "available");
export const comingSoonProTools = proTools.filter((t) => t.status === "coming-soon");

/** "Start now" for the AI Lead Assistant: the quote form with the tool preselected. */
export const aiLeadAssistantStartHref = serviceQuoteHref("ai-lead-assistant", "monthly-under-300");

/** "Request early access" for coming-soon tools: the quote form with that request preselected. */
export const earlyAccessHref = serviceQuoteHref("pro-tool-early-access", "monthly-under-300");
