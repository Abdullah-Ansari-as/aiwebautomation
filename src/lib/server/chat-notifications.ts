import "server-only";
import { ObjectId } from "mongodb";
import { COLLECTIONS } from "../../../db/schema.mjs";
import { assistantsCollection, conversationsCollection } from "./assistants";
import { escapeHtml, getEmailConfig, sendEmail } from "./email";
import { logServerError } from "./log";
import { getCollection, type NotificationStatus } from "./mongodb";
import { consumeRateLimit } from "./rate-limit";

/**
 * Caps on lead emails, so nobody can flood a client's inbox through the chat:
 * per visitor (IP) and per assistant, per hour. Leads over the cap are still
 * saved in the admin; only the email is skipped.
 */
const LEAD_EMAILS_PER_IP_HOUR = 3;
const LEAD_EMAILS_PER_ASSISTANT_HOUR = 30;

/**
 * Emails a lead captured by a website chat assistant to the business: the
 * assistant's notify email, else the client's email, else the owner's
 * LEADS_NOTIFY_EMAIL. Includes the contact details and the chat so far.
 * At most one email per conversation (atomic pending → sending claim).
 * Never throws: it runs in `after()`, once the visitor has their reply.
 */
export async function notifyChatLead(conversationId: string): Promise<void> {
  try {
    const conversations = await conversationsCollection();
    const _id = new ObjectId(conversationId);
    const claimed = await conversations.findOneAndUpdate({ _id, leadNotificationStatus: "pending" }, { $set: { leadNotificationStatus: "sending" } }, { returnDocument: "after" });
    if (!claimed?.lead) return;
    const setStatus = (status: NotificationStatus) => conversations.updateOne({ _id }, { $set: { leadNotificationStatus: status } });

    const config = getEmailConfig();
    if (!config.ok) {
      if (config.reason !== "missing") console.warn(`[chat] Lead email skipped: ${config.reason}`);
      await setStatus("not_configured");
      return;
    }

    const assistant = await (await assistantsCollection()).findOne({ _id: claimed.assistantId });
    if (!assistant) {
      await setStatus("failed");
      return;
    }
    const [byIp, byAssistant] = await Promise.all([
      claimed.ipHash ? consumeRateLimit(`chat:leadmail:ip:${claimed.ipHash}`, LEAD_EMAILS_PER_IP_HOUR, 3600) : Promise.resolve({ allowed: true }),
      consumeRateLimit(`chat:leadmail:${claimed.assistantId.toHexString()}`, LEAD_EMAILS_PER_ASSISTANT_HOUR, 3600),
    ]);
    if (!byIp.allowed || !byAssistant.allowed) {
      console.warn(`[chat] Lead email skipped for conversation ${conversationId}: hourly email limit reached (lead is saved in the admin)`);
      await setStatus("failed");
      return;
    }
    const client = assistant.clientId ? await (await getCollection<{ _id: ObjectId; email: string }>(COLLECTIONS.clients)).findOne({ _id: assistant.clientId }, { projection: { email: 1 } }) : null;
    const to = assistant.notifyEmail ?? client?.email ?? config.to;

    const { lead } = claimed;
    const rows: [string, string][] = [
      ["Name", lead.name],
      ["Phone", lead.phone ?? "—"],
      ["Email", lead.email ?? "—"],
      ["What they need", lead.need || "—"],
      ["Page", claimed.pageUrl ?? "—"],
    ];
    const transcript = claimed.messages.slice(-30);
    const html = `<div style="font-family:system-ui,sans-serif;font-size:14px;color:#111;max-width:620px">
<h2 style="margin:0 0 4px">New lead from your website chat</h2>
<p style="margin:0 0 14px;color:#555">${escapeHtml(assistant.name)} · captured by your AI assistant</p>
<table cellpadding="6" style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="color:#666;vertical-align:top;white-space:nowrap">${escapeHtml(k)}</td><td style="white-space:pre-wrap">${escapeHtml(v)}</td></tr>`).join("")}</table>
<h3 style="margin:20px 0 8px">Conversation</h3>
${transcript
  .map((m) => `<p style="margin:0 0 8px"><strong style="color:${m.role === "user" ? "#111" : "#6d4aff"}">${m.role === "user" ? "Visitor" : "Assistant"}:</strong> <span style="white-space:pre-wrap">${escapeHtml(m.text)}</span></p>`)
  .join("\n")}
<p style="margin-top:20px;color:#555">${lead.email ? `Reply to this email to answer ${escapeHtml(lead.name)} directly. ` : ""}Please contact them soon: fast replies win more jobs.</p>
</div>`;
    const text = `New lead from your website chat (${assistant.name})\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nConversation:\n${transcript.map((m) => `${m.role === "user" ? "Visitor" : "Assistant"}: ${m.text}`).join("\n")}`;

    try {
      await sendEmail(config, {
        to,
        subject: `New website lead: ${lead.name}${lead.phone ? ` (${lead.phone})` : ""}`,
        html,
        text,
        replyTo: lead.email ?? undefined,
        idempotencyKey: `chat-lead-${conversationId}`,
      });
      await setStatus("sent");
    } catch (error) {
      logServerError(`[chat] Lead email for conversation ${conversationId} failed (to the ${to === config.to ? "owner" : "client"})`, error);
      await setStatus("failed").catch(() => {});
    }
  } catch (error) {
    logServerError("[chat] Lead notification could not be processed", error);
  }
}

/** Admin link to a conversation (used in activity entries). */
export function conversationAdminPath(assistantId: string, conversationId: string): string {
  return `/admin/assistants/${assistantId}/conversations/${conversationId}`;
}
