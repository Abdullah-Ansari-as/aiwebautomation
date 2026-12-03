"use server";

import { refresh } from "next/cache";
import { actorLabel, requireAdmin } from "@/lib/auth/session";
import { ASSISTANT_DEFAULTS, ASSISTANT_LIMITS, ASSISTANT_STATUSES, WIDGET_POSITIONS, isHexColor, toOrigin } from "@/lib/assistant-options";
import { isOneOf } from "@/lib/inquiry-options";
import { cleanText, normalizeEmail } from "@/lib/sanitize";
import { logActivity } from "@/lib/server/activity";
import { createAssistant, deleteAssistant, isPublicId, setAssistantStatus, updateAssistant, type AssistantInput } from "@/lib/server/assistants";
import { isObjectIdString } from "@/lib/server/ids";
import { logServerError } from "@/lib/server/log";
import { saveSiteAssistant } from "@/lib/server/settings";
import type { ActionState } from "./types";

const FAILED = "Something went wrong. Please try again.";

function lines(value: FormDataEntryValue | null): string[] {
  return cleanText(value, { multiline: true })
    .split(/[\n,]+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Not exported: every export of a "use server" file becomes a callable endpoint. */
function parseAssistantForm(formData: FormData): { input?: AssistantInput; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};
  const clientIdRaw = cleanText(formData.get("clientId"));
  const name = cleanText(formData.get("name"));
  const status = cleanText(formData.get("status")) || "active";
  const greeting = cleanText(formData.get("greeting")) || ASSISTANT_DEFAULTS.greeting;
  const knowledge = cleanText(formData.get("knowledge"), { multiline: true });
  const instructions = cleanText(formData.get("instructions"), { multiline: true });
  const quickReplies = cleanText(formData.get("quickReplies"), { multiline: true })
    .split("\n")
    .map((q) => q.trim())
    .filter(Boolean);
  const notifyRaw = cleanText(formData.get("notifyEmail"));
  const notifyEmail = notifyRaw ? normalizeEmail(notifyRaw) : null;
  const originLines = lines(formData.get("allowedOrigins"));
  const accentColor = cleanText(formData.get("accentColor")) || ASSISTANT_DEFAULTS.accentColor;
  const position = cleanText(formData.get("position")) || "right";
  const dailyMessageLimit = Number(cleanText(formData.get("dailyMessageLimit")) || ASSISTANT_DEFAULTS.dailyMessageLimit);

  if (clientIdRaw && !isObjectIdString(clientIdRaw)) fieldErrors.clientId = "Choose a client from the list.";
  if (name.length < 2 || name.length > ASSISTANT_LIMITS.name) fieldErrors.name = "Enter the business name visitors will see (2–80 characters).";
  if (!isOneOf(ASSISTANT_STATUSES, status)) fieldErrors.status = "Choose a status.";
  if (greeting.length > ASSISTANT_LIMITS.greeting) fieldErrors.greeting = `Keep the greeting under ${ASSISTANT_LIMITS.greeting} characters.`;
  if (knowledge.length > ASSISTANT_LIMITS.knowledge) fieldErrors.knowledge = `Keep this under ${ASSISTANT_LIMITS.knowledge.toLocaleString("en-US")} characters.`;
  if (instructions.length > ASSISTANT_LIMITS.instructions) fieldErrors.instructions = `Keep this under ${ASSISTANT_LIMITS.instructions.toLocaleString("en-US")} characters.`;
  if (quickReplies.length > ASSISTANT_LIMITS.quickReplies) fieldErrors.quickReplies = `Add at most ${ASSISTANT_LIMITS.quickReplies} suggested questions.`;
  else if (quickReplies.some((q) => q.length > ASSISTANT_LIMITS.quickReply)) fieldErrors.quickReplies = `Keep each question under ${ASSISTANT_LIMITS.quickReply} characters.`;
  if (notifyRaw && !notifyEmail) fieldErrors.notifyEmail = "Enter a valid email address.";

  const allowedOrigins: string[] = [];
  for (const line of originLines) {
    const origin = toOrigin(line);
    if (!origin) {
      fieldErrors.allowedOrigins = `“${line.slice(0, 60)}” isn't a website address. Use one per line, e.g. mikesplumbing.com`;
      break;
    }
    if (!allowedOrigins.includes(origin)) allowedOrigins.push(origin);
  }
  if (allowedOrigins.length > ASSISTANT_LIMITS.allowedOrigins) fieldErrors.allowedOrigins = `Add at most ${ASSISTANT_LIMITS.allowedOrigins} websites.`;
  if (!isHexColor(accentColor)) fieldErrors.accentColor = "Use a colour like #6d4aff.";
  if (!isOneOf(WIDGET_POSITIONS, position)) fieldErrors.position = "Choose a position.";
  if (!Number.isInteger(dailyMessageLimit) || dailyMessageLimit < ASSISTANT_LIMITS.dailyMin || dailyMessageLimit > ASSISTANT_LIMITS.dailyMax) {
    fieldErrors.dailyMessageLimit = `Use a number between ${ASSISTANT_LIMITS.dailyMin} and ${ASSISTANT_LIMITS.dailyMax.toLocaleString("en-US")}.`;
  }

  if (Object.keys(fieldErrors).length > 0 || !isOneOf(ASSISTANT_STATUSES, status) || !isOneOf(WIDGET_POSITIONS, position)) return { fieldErrors };
  return {
    fieldErrors,
    input: {
      clientId: clientIdRaw || null,
      name,
      status,
      greeting,
      knowledge,
      instructions,
      quickReplies,
      notifyEmail,
      allowedOrigins,
      accentColor: accentColor.toLowerCase(),
      position,
      dailyMessageLimit,
    },
  };
}

export async function saveAssistantAction(assistantId: string | null, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin("admin");
  const { input, fieldErrors } = parseAssistantForm(formData);
  if (!input) return { error: "Please check the highlighted fields.", fieldErrors };
  try {
    if (assistantId) {
      if (!isObjectIdString(assistantId)) return { error: "This assistant no longer exists." };
      const result = await updateAssistant(assistantId, input);
      if (!result.ok) return { error: result.error };
      await logActivity(actorLabel(session), "assistant.updated", `Updated AI assistant ${input.name}`, `/admin/assistants/${assistantId}`);
      refresh();
      return { ok: true, message: "Assistant saved. Changes reach the website within a minute.", redirectTo: `/admin/assistants/${assistantId}` };
    }
    const result = await createAssistant(input);
    if (!result.ok) return { error: result.error };
    await logActivity(actorLabel(session), "assistant.created", `New AI assistant ${input.name}`, `/admin/assistants/${result.id}`);
    return { ok: true, message: "Assistant created.", redirectTo: `/admin/assistants/${result.id}` };
  } catch (error) {
    logServerError("[assistants] save failed", error);
    return { error: FAILED };
  }
}

export async function deleteAssistantAction(assistantId: string): Promise<ActionState> {
  const session = await requireAdmin("admin");
  if (!isObjectIdString(assistantId)) return { error: "Invalid assistant." };
  try {
    const result = await deleteAssistant(assistantId);
    if (!result.ok) return { error: result.error };
    await logActivity(actorLabel(session), "assistant.deleted", `Deleted AI assistant ${result.name}`, "/admin/assistants");
  } catch (error) {
    logServerError("[assistants] delete failed", error);
    return { error: FAILED };
  }
  return { ok: true, message: "Assistant deleted.", redirectTo: "/admin/assistants" };
}

/** Quick Active / Paused switch (e.g. "Activate" after reviewing an onboarding draft). */
export async function setAssistantStatusAction(assistantId: string, status: string): Promise<ActionState> {
  const session = await requireAdmin("admin");
  if (!isObjectIdString(assistantId) || !isOneOf(ASSISTANT_STATUSES, status)) return { error: "Invalid assistant." };
  try {
    const result = await setAssistantStatus(assistantId, status);
    if (!result.ok) return { error: result.error };
    await logActivity(actorLabel(session), "assistant.status", `${status === "active" ? "Activated" : "Paused"} AI assistant ${result.name}`, `/admin/assistants/${assistantId}`);
  } catch (error) {
    logServerError("[assistants] status change failed", error);
    return { error: FAILED };
  }
  refresh();
  return { ok: true, message: status === "active" ? "Assistant is live. Send the install code to the client." : "Assistant paused. The chat is hidden on the website." };
}

/** Shows this assistant on the owner's own website (or removes it with an empty id). */
export async function setSiteAssistantAction(publicId: string): Promise<ActionState> {
  const session = await requireAdmin("admin");
  if (publicId && !isPublicId(publicId)) return { error: "Invalid assistant." };
  try {
    await saveSiteAssistant(publicId, actorLabel(session));
    await logActivity(actorLabel(session), "assistant.site", publicId ? "Turned on the chat assistant on the website" : "Removed the chat assistant from the website", "/admin/assistants");
  } catch (error) {
    logServerError("[assistants] site assistant failed", error);
    return { error: FAILED };
  }
  refresh();
  return { ok: true, message: publicId ? "The assistant now appears on your website." : "The assistant was removed from your website." };
}
