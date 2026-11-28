import { logServerError } from "@/lib/server/log";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { isOriginAllowed, preflightResponse, resolveWidgetAssistant, toPublicConfig, widgetJson } from "@/lib/server/widget";

/**
 * Public settings for the chat widget (name, greeting, colours). Called by
 * /widget.js on the client's website. Unknown, paused or not-allowed
 * assistants get an error and the widget stays hidden.
 */
export async function GET(request: Request): Promise<Response> {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!isDatabaseConfigured()) return widgetJson({ error: "unavailable" }, 503, request);
  try {
    const assistant = await resolveWidgetAssistant(id);
    if (!assistant) return widgetJson({ error: "not_found" }, 404, request);
    if (!isOriginAllowed(assistant, request.headers.get("origin"), request)) return widgetJson({ error: "origin_not_allowed" }, 403, request);
    // Short browser cache: setting changes show up within a minute.
    return widgetJson(toPublicConfig(assistant), 200, request, { "Cache-Control": "private, max-age=60" });
  } catch (error) {
    logServerError("[widget] config failed", error);
    return widgetJson({ error: "unavailable" }, 503, request);
  }
}

export function OPTIONS(request: Request): Response {
  return preflightResponse(request);
}
