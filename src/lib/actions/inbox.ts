"use server";

import { refresh } from "next/cache";
import { actorLabel, requireAdmin } from "@/lib/auth/session";
import { FORM_LIMITS, MESSAGE_STATUSES, SUBMISSION_STATUSES } from "@/lib/form-options";
import { isOneOf, optionLabel } from "@/lib/inquiry-options";
import { cleanText } from "@/lib/sanitize";
import { logActivity } from "@/lib/server/activity";
import { isObjectIdString } from "@/lib/server/ids";
import { logServerError } from "@/lib/server/log";
import { deleteMessageReplies, REQUEST_KEY_PATTERN, sendMessageReply } from "@/lib/server/message-replies";
import { deleteMessage, setMessageStatus } from "@/lib/server/messages";
import { consumeRateLimit } from "@/lib/server/rate-limit";
import { deleteSubmission, reviewSubmission } from "@/lib/server/submissions";
import { deleteSubscriber } from "@/lib/server/subscribers";
import type { ActionState } from "./types";

const FAILED = "Something went wrong. Please try again.";

export async function setMessageStatusAction(id: string, status: string): Promise<ActionState> {
  const session = await requireAdmin("admin");
  if (!isObjectIdString(id) || !isOneOf(MESSAGE_STATUSES, status)) return { error: "Invalid request." };
  try {
    const message = await setMessageStatus(id, status);
    if (!message) return { error: "This message no longer exists." };
    await logActivity(actorLabel(session), "message.status", `Message from ${message.name} marked ${optionLabel(MESSAGE_STATUSES, status).toLowerCase()}`, `/admin/messages/${id}`);
  } catch (error) {
    logServerError("[messages] status failed", error);
    return { error: FAILED };
  }
  refresh();
  return { ok: true, message: "Updated." };
}

/** Replies sent per team member per hour (stops a stolen session from mass-mailing). */
const REPLIES_PER_HOUR = 30;

/** Sends a reply to a contact-form message from the site's own address (hannah@…) and keeps it with the message. */
export async function sendMessageReplyAction(id: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin("admin");
  const body = cleanText(formData.get("body"), { multiline: true });
  const requestKey = cleanText(formData.get("requestKey"));
  if (!isObjectIdString(id) || !REQUEST_KEY_PATTERN.test(requestKey)) return { error: "Invalid request." };
  if (!body) return { error: "Write your reply first.", fieldErrors: { body: "Write your reply first." } };
  if (body.length > FORM_LIMITS.reply) return { error: `Keep the reply under ${FORM_LIMITS.reply} characters.`, fieldErrors: { body: "Too long." } };

  const limit = await consumeRateLimit(`message-reply:${session.userId}`, REPLIES_PER_HOUR, 3600);
  if (!limit.allowed) return { error: "Too many replies in a short time. Please wait a few minutes." };

  let sent: { to: string; fromAddress: string };
  try {
    const result = await sendMessageReply({ messageId: id, body, requestKey, sentBy: actorLabel(session) });
    if (!result.ok) return { error: result.error };
    sent = result;
    await logActivity(actorLabel(session), "message.replied", `Replied by email to ${result.name}`, `/admin/messages/${id}`);
  } catch (error) {
    logServerError("[messages] reply failed", error);
    return { error: "The email couldn't be sent. Nothing was saved; please try again in a moment." };
  }
  refresh();
  return { ok: true, message: `Reply sent to ${sent.to} from ${sent.fromAddress}.` };
}

export async function deleteMessageAction(id: string): Promise<ActionState> {
  const session = await requireAdmin("admin");
  if (!isObjectIdString(id)) return { error: "Invalid request." };
  try {
    const message = await deleteMessage(id);
    if (!message) return { error: "This message no longer exists." };
    await deleteMessageReplies(id);
    await logActivity(actorLabel(session), "message.deleted", `Deleted message from ${message.name}`, "/admin/messages");
  } catch (error) {
    logServerError("[messages] delete failed", error);
    return { error: FAILED };
  }
  return { ok: true, message: "Message deleted.", redirectTo: "/admin/messages" };
}

export async function reviewSubmissionAction(id: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin("admin");
  const status = cleanText(formData.get("status"));
  const note = cleanText(formData.get("note"), { multiline: true }).slice(0, FORM_LIMITS.reviewNote) || null;
  if (!isObjectIdString(id) || !isOneOf(SUBMISSION_STATUSES, status)) return { error: "Invalid request." };
  try {
    const submission = await reviewSubmission(id, status, note, session.name.slice(0, 254));
    if (!submission) return { error: "This submission no longer exists." };
    await logActivity(actorLabel(session), "submission.reviewed", `${submission.toolName} submission ${status === "pending" ? "moved back to pending" : status}`, "/admin/submissions");
  } catch (error) {
    logServerError("[submissions] review failed", error);
    return { error: FAILED };
  }
  refresh();
  return { ok: true, message: "Saved." };
}

export async function deleteSubmissionAction(id: string): Promise<ActionState> {
  const session = await requireAdmin("admin");
  if (!isObjectIdString(id)) return { error: "Invalid request." };
  try {
    const submission = await deleteSubmission(id);
    if (!submission) return { error: "This submission no longer exists." };
    await logActivity(actorLabel(session), "submission.deleted", `Deleted submission ${submission.toolName}`, "/admin/submissions");
  } catch (error) {
    logServerError("[submissions] delete failed", error);
    return { error: FAILED };
  }
  refresh();
  return { ok: true, message: "Submission deleted." };
}

export async function deleteSubscriberAction(id: string): Promise<ActionState> {
  const session = await requireAdmin("admin");
  if (!isObjectIdString(id)) return { error: "Invalid request." };
  try {
    const subscriber = await deleteSubscriber(id);
    if (!subscriber) return { error: "This subscriber no longer exists." };
    await logActivity(actorLabel(session), "subscriber.deleted", "Deleted a newsletter subscriber (data removal)", "/admin/subscribers");
  } catch (error) {
    logServerError("[subscribers] delete failed", error);
    return { error: FAILED };
  }
  refresh();
  return { ok: true, message: "Subscriber deleted." };
}
