import "server-only";
import { bookingLink } from "@/lib/contact";
import { BUDGET_OPTIONS, CONTACT_METHOD_OPTIONS, categoryLabel, optionLabel } from "@/lib/inquiry-options";
import { getAppUrl } from "./app-url";
import { escapeHtml, getEmailConfig, sendEmail } from "./email";
import { claimLeadConfirmation, claimLeadNotification, setLeadConfirmationStatus, setLeadNotificationStatus, type NewLead } from "./leads";
import { logServerError } from "./log";
import { getBusinessSettings } from "./settings";

/**
 * Emails the team about a new lead. Runs after the visitor's response has
 * been sent; the lead is already saved, so an email failure only marks the
 * lead's notification as "failed" — nothing is lost. The atomic claim
 * guarantees at most one email per lead, even if this is called twice.
 */
export async function notifyNewLead(id: string, reference: string, lead: NewLead): Promise<void> {
  // Runs in `after()`, outside the request: never throw, always log.
  await Promise.all([
    sendLeadNotification(id, reference, lead).catch((error: unknown) => logServerError(`[inquiry] Notification for ${reference} could not be processed`, error)),
    sendLeadConfirmation(id, reference, lead).catch((error: unknown) => logServerError(`[inquiry] Auto-reply for ${reference} could not be processed`, error)),
  ]);
}

const CONTACT_PHRASE: Record<NewLead["contactMethod"], string> = { email: "by email", whatsapp: "on WhatsApp", phone: "by phone" };

/**
 * "We've received your request" email to the person who filled in the form,
 * with their reference number. Replies go to the team's inbox
 * (LEADS_NOTIFY_EMAIL). At most one per lead.
 *
 * Note: until a domain is verified in Resend, Resend only delivers to the
 * account owner's own address, so auto-replies to other people are marked
 * "failed" (the lead itself is always saved).
 */
async function sendLeadConfirmation(id: string, reference: string, lead: NewLead): Promise<void> {
  if (!(await claimLeadConfirmation(id))) return;

  const config = getEmailConfig();
  if (!config.ok) {
    await setLeadConfirmationStatus(id, "not_configured");
    return;
  }

  const settings = await getBusinessSettings();
  const business = settings.businessName;
  // The name is typed by a stranger: never echo anything that looks like a link or address into our email.
  const typedFirstName = lead.fullName.split(/\s+/)[0] ?? "";
  const firstName = /^[\p{L}][\p{L}'-]{0,39}$/u.test(typedFirstName) ? typedFirstName : "there";
  const booking = settings.bookingUrl || bookingLink();
  const what = lead.kind === "sponsor" ? "sponsorship inquiry" : "request";
  const rows: [string, string][] = [
    ["Reference", reference],
    [lead.kind === "sponsor" ? "Sponsorship" : "Service", categoryLabel(lead.category)],
    ["Budget", optionLabel(BUDGET_OPTIONS, lead.budget)],
  ];

  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.55;color:#111;max-width:560px">
<p>Hi ${escapeHtml(firstName)},</p>
<p>Thanks for contacting ${escapeHtml(business)}! We've received your ${what} and will get back to you within one business day ${CONTACT_PHRASE[lead.contactMethod]}.</p>
<table cellpadding="6" style="border-collapse:collapse;margin:8px 0 4px">${rows.map(([k, v]) => `<tr><td style="color:#666">${escapeHtml(k)}</td><td><strong>${escapeHtml(v)}</strong></td></tr>`).join("")}</table>
${booking ? `<p>Want to talk sooner? <a href="${escapeHtml(booking)}">Book a free call</a> at a time that suits you.</p>` : ""}
<p>If you'd like to add anything, just reply to this email.</p>
<p>Best regards,<br>The ${escapeHtml(business)} team<br><a href="${escapeHtml(settings.website)}">${escapeHtml(settings.website.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</a></p>
<p style="margin-top:24px;font-size:12px;color:#888">You're receiving this because this address was used to send a request on our website. If that wasn't you, you can ignore this email.</p>
</div>`;
  const text = `Hi ${firstName},

Thanks for contacting ${business}! We've received your ${what} and will get back to you within one business day ${CONTACT_PHRASE[lead.contactMethod]}.

${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}
${booking ? `\nWant to talk sooner? Book a free call: ${booking}\n` : ""}
If you'd like to add anything, just reply to this email.

Best regards,
The ${business} team
${settings.website}

You're receiving this because this address was used to send a request on our website. If that wasn't you, you can ignore this email.`;

  try {
    await sendEmail(config, {
      to: lead.email,
      subject: `We've received your ${what} (${reference})`,
      html,
      text,
      replyTo: config.to,
      idempotencyKey: `lead-confirm-${id}`,
    });
    await setLeadConfirmationStatus(id, "sent");
  } catch (error) {
    logServerError(`[inquiry] Auto-reply for ${reference} failed`, error);
    await setLeadConfirmationStatus(id, "failed").catch(() => {});
  }
}

async function sendLeadNotification(id: string, reference: string, lead: NewLead): Promise<void> {
  if (!(await claimLeadNotification(id))) return;

  const config = getEmailConfig();
  if (!config.ok) {
    if (config.reason !== "missing") console.warn(`[inquiry] Email notification skipped: ${config.reason}`);
    await setLeadNotificationStatus(id, "not_configured");
    return;
  }

  const kindLabel = lead.kind === "sponsor" ? "Sponsor inquiry" : "Service inquiry";
  const adminUrl = `${getAppUrl()}/admin/leads/${id}`;
  const rows: [string, string][] = [
    ["Reference", reference],
    ["Name", lead.fullName],
    ["Email", lead.email],
    ["Company", lead.company],
    ["Website", lead.website ?? "—"],
    [lead.kind === "sponsor" ? "Sponsorship" : "Service", categoryLabel(lead.category)],
    ["Budget", optionLabel(BUDGET_OPTIONS, lead.budget)],
    ["Preferred contact", optionLabel(CONTACT_METHOD_OPTIONS, lead.contactMethod)],
    ["Phone", lead.phone ?? "—"],
    ["Sent from", lead.sourcePath ?? "—"],
  ];

  const html = `<div style="font-family:system-ui,sans-serif;font-size:14px;color:#111">
<h2 style="margin:0 0 12px">${escapeHtml(kindLabel)} from ${escapeHtml(lead.fullName)}</h2>
<table cellpadding="6" style="border-collapse:collapse">${rows
    .map(([k, v]) => `<tr><td style="color:#666;vertical-align:top">${escapeHtml(k)}</td><td>${escapeHtml(v)}</td></tr>`)
    .join("")}</table>
<h3 style="margin:16px 0 6px">Project details</h3>
<p style="white-space:pre-wrap;margin:0">${escapeHtml(lead.description)}</p>
<p style="margin-top:20px"><a href="${escapeHtml(adminUrl)}">Open in admin</a> · Reply to this email to answer ${escapeHtml(lead.fullName)} directly.</p>
</div>`;
  const text = `${kindLabel} from ${lead.fullName}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nProject details:\n${lead.description}\n\nOpen in admin: ${adminUrl}`;

  try {
    await sendEmail(config, {
      to: config.to,
      subject: `${kindLabel} ${reference}: ${categoryLabel(lead.category)} — ${lead.company}`,
      html,
      text,
      replyTo: lead.email,
      idempotencyKey: `lead-${id}`,
    });
    await setLeadNotificationStatus(id, "sent");
  } catch (error) {
    logServerError(`[inquiry] Notification email for ${reference} failed`, error);
    await setLeadNotificationStatus(id, "failed").catch(() => {});
  }
}
