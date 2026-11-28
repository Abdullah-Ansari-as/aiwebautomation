import { after } from "next/server";
import { logActivity } from "@/lib/server/activity";
import { conversationAdminPath, notifyChatLead } from "@/lib/server/chat-notifications";
import { handleChatMessage } from "@/lib/server/chat";
import { logServerError } from "@/lib/server/log";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { getClientIp } from "@/lib/server/request";
import { isOriginAllowed, preflightResponse, resolveWidgetAssistant, safePageUrl, widgetJson } from "@/lib/server/widget";

/**
 * One visitor message in → the assistant's reply out. Called by /widget.js
 * from the client's website (cross-origin, so CORS headers are set).
 * Body: { assistant, conversation?, message, page? } — at most 8 KB of JSON.
 */

const MAX_BODY = 8 * 1024;

export async function POST(request: Request): Promise<Response> {
  if (!isDatabaseConfigured()) return widgetJson({ error: "The chat is unavailable right now." }, 503, request);

  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return widgetJson({ error: "Message too long." }, 413, request);
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return widgetJson({ error: "Invalid request." }, 400, request);
  }

  try {
    const assistant = await resolveWidgetAssistant(typeof body.assistant === "string" ? body.assistant : "");
    if (!assistant) return widgetJson({ error: "This chat is not available." }, 404, request);
    const origin = request.headers.get("origin");
    if (!isOriginAllowed(assistant, origin, request)) return widgetJson({ error: "This chat is not enabled for this website." }, 403, request);

    const result = await handleChatMessage({
      assistant,
      conversationKey: typeof body.conversation === "string" ? body.conversation : null,
      message: body.message,
      pageUrl: safePageUrl(body.page),
      origin: origin?.slice(0, 200) ?? null,
      ip: getClientIp(request.headers),
    });
    if (!result.ok) {
      return widgetJson({ error: result.error }, result.status, request, result.retryAfterSeconds ? { "Retry-After": String(result.retryAfterSeconds) } : {});
    }

    if (result.notifyLead) {
      const assistantId = assistant._id.toHexString();
      after(async () => {
        await notifyChatLead(result.conversationId);
        await logActivity("website", "chat.lead", `New chat lead for ${assistant.name}`, conversationAdminPath(assistantId, result.conversationId));
      });
    }
    return widgetJson({ conversation: result.conversationKey, reply: result.reply, lead: result.leadCaptured }, 200, request);
  } catch (error) {
    logServerError("[widget] chat failed", error);
    return widgetJson({ error: "Something went wrong. Please try again." }, 500, request);
  }
}

export function OPTIONS(request: Request): Response {
  return preflightResponse(request);
}
