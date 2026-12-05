import "server-only";
import { ObjectId } from "mongodb";
import { COLLECTIONS } from "../../../db/schema.mjs";
import { siteConfig } from "@/data/site";
import { requireAdmin } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/utils";
import { escapeHtml, getEmailConfig, sendEmail } from "./email";
import { toObjectId } from "./ids";
import type { MessageDocument } from "./messages";
import { getCollection, isDuplicateKeyError } from "./mongodb";
import { getBusinessSettings } from "./settings";

/**
 * Replies to contact-form messages, written and sent inside the admin.
 * Every reply goes out from the site's own address (siteConfig.email,
 * hannah@…) through Resend, whoever on the team writes it, so no personal or
 * other company mailbox is ever involved. Replies are kept with the message.
 */

export interface MessageReplyDocument {
  _id: ObjectId;
  messageId: ObjectId;
  requestKey: string;
  from: string;
  to: string;
  subject: string;
  body: string;
  sentBy: string;
  sentAt: Date;
}

export interface MessageReplyItem {
  id: string;
  from: string;
  to: string;
  subject: string;
  body: string;
  sentBy: string;
  sentAt: string;
}

export const REQUEST_KEY_PATTERN = /^[0-9a-f-]{36}$/;

const replies = () => getCollection<MessageReplyDocument>(COLLECTIONS.messageReplies);

/**
 * The From header for replies. Uses EMAIL_FROM when it already is the site
 * address (keeps its display name), otherwise "Hannah at WebAIAutomation
 * <hannah@…>", so replies never go out from a test or personal sender.
 */
export function replyFromHeader(): string {
  const configured = process.env.EMAIL_FROM?.trim() ?? "";
  const address = (configured.match(/<([^<>]+)>\s*$/)?.[1] ?? configured).trim().toLowerCase();
  if (address === siteConfig.email && !/[\r\n]/.test(configured)) return configured;
  const local = siteConfig.email.split("@")[0];
  return `${local.charAt(0).toUpperCase()}${local.slice(1)} at ${siteConfig.name} <${siteConfig.email}>`;
}

function toItem(d: MessageReplyDocument): MessageReplyItem {
  return { id: d._id.toHexString(), from: d.from, to: d.to, subject: d.subject, body: d.body, sentBy: d.sentBy, sentAt: d.sentAt.toISOString() };
}

export async function listMessageReplies(messageId: string): Promise<MessageReplyItem[]> {
  await requireAdmin();
  const _id = toObjectId(messageId);
  if (!_id) return [];
  const docs = await (await replies()).find({ messageId: _id }).sort({ sentAt: 1 }).limit(100).toArray();
  return docs.map(toItem);
}

export async function deleteMessageReplies(messageId: string): Promise<void> {
  await requireAdmin("admin");
  const _id = toObjectId(messageId);
  if (!_id) return;
  await (await replies()).deleteMany({ messageId: _id });
}

const paragraphsHtml = (text: string) =>
  text
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");

export type SendReplyResult = { ok: true; to: string; name: string; fromAddress: string } | { ok: false; error: string };

/**
 * Emails a reply to the sender of a message and stores it. Resend's
 * idempotency key and the unique requestKey make a double submit harmless.
 * Throws if Resend rejects the email (the caller logs it).
 */
export async function sendMessageReply(input: { messageId: string; body: string; requestKey: string; sentBy: string }): Promise<SendReplyResult> {
  await requireAdmin("admin");
  const _id = toObjectId(input.messageId);
  if (!_id || !REQUEST_KEY_PATTERN.test(input.requestKey)) return { ok: false, error: "Invalid request." };

  const messages = await getCollection<MessageDocument>(COLLECTIONS.messages);
  const message = await messages.findOne({ _id });
  if (!message) return { ok: false, error: "This message no longer exists." };

  const collection = await replies();
  const result = { ok: true as const, to: message.email, name: message.name, fromAddress: siteConfig.email };
  if (await collection.findOne({ requestKey: input.requestKey }, { projection: { _id: 1 } })) return result;

  const config = getEmailConfig();
  if (!config.ok) return { ok: false, error: "Email isn't set up (RESEND_API_KEY and EMAIL_FROM), so nothing was sent." };

  const from = replyFromHeader();
  const settings = await getBusinessSettings();
  const site = settings.website.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const subject = `Re: your message (${message.reference})`;
  const received = formatDateTime(message.createdAt.toISOString());
  const quoted = message.message
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");

  const text = `${input.body}

--
${settings.businessName}
${settings.website}

On ${received}, ${message.name} wrote:
${quoted}`;

  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.55;color:#111;max-width:600px">
${paragraphsHtml(input.body)}
<p style="margin:20px 0 0;color:#555;font-size:13px">${escapeHtml(settings.businessName)} · <a href="${escapeHtml(settings.website)}">${escapeHtml(site)}</a></p>
<div style="margin-top:24px;padding-left:12px;border-left:3px solid #ddd;color:#666;font-size:13px">
<p style="margin:0 0 8px">On ${escapeHtml(received)}, ${escapeHtml(message.name)} wrote:</p>
${paragraphsHtml(message.message)}
</div>
</div>`;

  await sendEmail({ ...config, from }, { to: message.email, subject, html, text, replyTo: siteConfig.email, idempotencyKey: `message-reply-${input.requestKey}` });

  const now = new Date();
  try {
    await collection.insertOne({ _id: new ObjectId(), messageId: _id, requestKey: input.requestKey, from, to: message.email, subject, body: input.body, sentBy: input.sentBy.slice(0, 400), sentAt: now });
  } catch (error) {
    // The same draft submitted twice at once: Resend sent it once, and one copy is stored.
    if (!isDuplicateKeyError(error)) throw error;
  }
  await messages.updateOne({ _id, status: { $ne: "archived" } }, { $set: { status: "replied", updatedAt: now } });
  return result;
}
