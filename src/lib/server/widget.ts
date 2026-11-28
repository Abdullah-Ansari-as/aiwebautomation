import "server-only";
import { expandOrigins, toOrigin } from "@/lib/assistant-options";
import { isAiConfigured } from "./ai-assistant";
import { findPublicAssistant, isPublicId, type AssistantDocument } from "./assistants";
import { getAppUrl } from "./app-url";
import { getBusinessSettings } from "./settings";

/**
 * Helpers for the public widget endpoints (/api/widget/*): which websites
 * may use an assistant, CORS headers, and the public config sent to the
 * browser (never the knowledge base, notify email or limits).
 */

/** Origins that may always use any assistant: this app itself (admin "test chat", the owner's site). */
function ownOrigins(request: Request): string[] {
  const origins = [toOrigin(getAppUrl())];
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) {
    const proto = request.headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
    origins.push(toOrigin(`${proto}://${host}`));
  }
  return origins.filter((o): o is string => Boolean(o));
}

/**
 * Is this request allowed to use the assistant? An assistant without allowed
 * websites works anywhere (the admin shows a warning); otherwise only its
 * websites (and their www. twins) and this app itself.
 *
 * Browsers always send `Origin` on cross-origin requests, so that's what we
 * check. Same-origin GETs (the admin test chat, the owner's own site) carry
 * no Origin; then the Referer is used, and a request with neither (not a
 * browser) is allowed: the lock stops other websites, not scripts. Per-IP
 * and per-day limits cap what a script could cost.
 */
export function isOriginAllowed(assistant: Pick<AssistantDocument, "allowedOrigins">, origin: string | null, request: Request): boolean {
  if (assistant.allowedOrigins.length === 0) return true;
  const source = origin ?? request.headers.get("referer");
  if (!source) return true;
  const normalized = toOrigin(source);
  if (!normalized) return false;
  return expandOrigins(assistant.allowedOrigins).includes(normalized) || ownOrigins(request).includes(normalized);
}

export function corsHeaders(origin: string | null): Record<string, string> {
  return origin && toOrigin(origin)
    ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" }
    : { Vary: "Origin" };
}

export function preflightResponse(request: Request): Response {
  const origin = request.headers.get("origin");
  return new Response(null, {
    status: 204,
    headers: {
      ...corsHeaders(origin),
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
    },
  });
}

export function widgetJson(body: unknown, status: number, request: Request, extra: Record<string, string> = {}): Response {
  return Response.json(body, {
    status,
    headers: { ...corsHeaders(request.headers.get("origin")), "Cache-Control": "no-store", "X-Robots-Tag": "noindex", ...extra },
  });
}

/** "site" means: the assistant chosen in Settings for this website. */
export async function resolveWidgetAssistant(id: string): Promise<AssistantDocument | null> {
  if (id === "site") {
    const { siteAssistantId } = await getBusinessSettings();
    return isPublicId(siteAssistantId) ? findPublicAssistant(siteAssistantId) : null;
  }
  return findPublicAssistant(id);
}

export interface PublicWidgetConfig {
  id: string;
  name: string;
  greeting: string;
  accentColor: string;
  position: "right" | "left";
  quickReplies: string[];
  ai: boolean;
  brandUrl: string;
}

export function toPublicConfig(assistant: AssistantDocument): PublicWidgetConfig {
  return {
    id: assistant.publicId,
    name: assistant.name,
    greeting: assistant.greeting,
    accentColor: assistant.accentColor,
    position: assistant.position,
    quickReplies: assistant.quickReplies,
    ai: isAiConfigured(),
    brandUrl: `${getAppUrl()}/services?utm_source=chat_widget&utm_medium=referral`,
  };
}

/** Keeps only origin + path of the page the visitor chatted from (query strings can contain personal data). */
export function safePageUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2000) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return `${url.origin}${url.pathname}`.slice(0, 500);
  } catch {
    return null;
  }
}
