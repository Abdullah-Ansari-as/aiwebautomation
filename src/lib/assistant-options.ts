/**
 * Shared settings for the AI chat assistants (client-safe: used by the admin
 * form and by the server validation, so both always agree).
 */

export const ASSISTANT_STATUSES = [
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
] as const;
export type AssistantStatus = (typeof ASSISTANT_STATUSES)[number]["value"];

export const WIDGET_POSITIONS = [
  { value: "right", label: "Bottom right" },
  { value: "left", label: "Bottom left" },
] as const;
export type WidgetPosition = (typeof WIDGET_POSITIONS)[number]["value"];

export type ChatMode = "ai" | "basic";

export const ASSISTANT_LIMITS = {
  name: 80,
  greeting: 300,
  knowledge: 20_000,
  instructions: 2_000,
  quickReply: 80,
  quickReplies: 4,
  allowedOrigins: 10,
  dailyMin: 10,
  dailyMax: 5_000,
  /** Longest single visitor message the widget accepts. */
  message: 1_000,
  /** Visitor messages per conversation before the assistant hands over to the team. */
  userMessagesPerConversation: 40,
} as const;

export const ASSISTANT_DEFAULTS = {
  greeting: "Hi there! 👋 How can we help you today?",
  accentColor: "#6d4aff",
  position: "right" as WidgetPosition,
  dailyMessageLimit: 300,
  quickReplies: ["What services do you offer?", "How much does it cost?", "I'd like a quote"],
};

/** Starter text for the knowledge box, so the owner knows what to fill in. */
export const KNOWLEDGE_TEMPLATE = `About us: (one or two sentences about the business)
Services: (list each service, one per line)
Prices: (starting prices or "price on request")
Service area: (cities / regions you cover)
Opening hours: (e.g. Mon–Fri 8am–6pm, Sat 9am–1pm)
Contact: (phone, email, address)
Booking: (how customers book, e.g. "we call back to confirm a time")
FAQs:
- Q: ...
  A: ...`;

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
export function isHexColor(value: string): boolean {
  return HEX_COLOR.test(value);
}

/**
 * Turns "mikesplumbing.com", "https://www.mikesplumbing.com/contact" or
 * "http://localhost:4100" into an origin ("https://mikesplumbing.com").
 * Returns null for anything that isn't a plain http(s) site address.
 */
export function toOrigin(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (!isLocal && !url.hostname.includes(".")) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Allowed origins for a website: "mikesplumbing.com" allows both the bare
 * domain and www. (and vice versa), over https.
 */
export function expandOrigins(origins: string[]): string[] {
  const out = new Set<string>();
  for (const origin of origins) {
    out.add(origin);
    try {
      const url = new URL(origin);
      if (url.hostname === "localhost" || url.hostname === "127.0.0.1") continue;
      const twin = url.hostname.startsWith("www.") ? url.hostname.slice(4) : `www.${url.hostname}`;
      out.add(`${url.protocol}//${twin}${url.port ? `:${url.port}` : ""}`);
    } catch {
      // Stored origins are validated; ignore anything unexpected.
    }
  }
  return [...out];
}

/** Embed snippet the client pastes into their website, before `</body>`. */
export function embedSnippet(appUrl: string, publicId: string): string {
  return `<script src="${appUrl}/widget.js" data-assistant="${publicId}" async></script>`;
}
