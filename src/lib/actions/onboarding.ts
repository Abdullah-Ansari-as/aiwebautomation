"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { refresh } from "next/cache";
import { COLLECTIONS } from "../../../db/schema.mjs";
import { siteConfig } from "@/data/site";
import { actorLabel, requireAdmin } from "@/lib/auth/session";
import { cleanText } from "@/lib/sanitize";
import { logActivity } from "@/lib/server/activity";
import { HONEYPOT_FIELD } from "@/lib/server/form-guard";
import { isObjectIdString } from "@/lib/server/ids";
import { logServerError } from "@/lib/server/log";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { notifyTeamOnce } from "@/lib/server/notify";
import { cancelOnboardingRequest, completeOnboarding, createOnboardingRequest, isOnboardingToken, parseOnboardingForm } from "@/lib/server/onboarding";
import { consumeRateLimit } from "@/lib/server/rate-limit";
import { getClientIp } from "@/lib/server/request";
import { hashIdentifier } from "@/lib/server/secrets";
import type { ActionState, PublicFormState } from "./types";

const FAILED = "Something went wrong. Please try again.";

/* ------------------------------------------------------------------ */
/* Admin                                                               */
/* ------------------------------------------------------------------ */

/** Creates a private onboarding link (optionally for a client) and opens it in the admin. */
export async function createOnboardingLinkAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin("admin");
  const clientId = cleanText(formData.get("clientId"));
  const businessName = cleanText(formData.get("businessName"));
  const fieldErrors: Record<string, string> = {};
  if (clientId && !isObjectIdString(clientId)) fieldErrors.clientId = "Choose a client from the list.";
  if (businessName.length > 80) fieldErrors.businessName = "Keep the business name under 80 characters.";
  if (!clientId && businessName.length < 2) fieldErrors.businessName = "Enter the business name, or choose a client.";
  if (Object.keys(fieldErrors).length > 0) return { error: "Please check the highlighted fields.", fieldErrors };
  try {
    const result = await createOnboardingRequest({ clientId: clientId || null, businessName }, actorLabel(session));
    if (!result.ok) return { error: result.error };
    await logActivity(actorLabel(session), "onboarding.created", `Created an onboarding link${businessName ? ` for ${businessName}` : ""}`, `/admin/onboarding/${result.id}`);
    return { ok: true, message: "Onboarding link created.", redirectTo: `/admin/onboarding/${result.id}` };
  } catch (error) {
    logServerError("[onboarding] create failed", error);
    return { error: FAILED };
  }
}

/** One click on the client page: a link pre-filled from that client's record. */
export async function createClientOnboardingLinkAction(clientId: string): Promise<ActionState> {
  const form = new FormData();
  form.set("clientId", clientId);
  return createOnboardingLinkAction({}, form);
}

export async function cancelOnboardingAction(id: string): Promise<ActionState> {
  const session = await requireAdmin("admin");
  if (!isObjectIdString(id)) return { error: "Invalid onboarding link." };
  try {
    const result = await cancelOnboardingRequest(id);
    if (!result.ok) return { error: result.error };
    await logActivity(actorLabel(session), "onboarding.cancelled", "Cancelled an onboarding link", `/admin/onboarding/${id}`);
  } catch (error) {
    logServerError("[onboarding] cancel failed", error);
    return { error: FAILED };
  }
  refresh();
  return { ok: true, message: "Link cancelled. The client can no longer open it." };
}

/* ------------------------------------------------------------------ */
/* Public: the client's form                                           */
/* ------------------------------------------------------------------ */

/**
 * Honeypot + "faster than a human" check. Unlike the other public forms there
 * is no maximum age: a client may leave this tab open for days before
 * finishing, and a silently dropped onboarding would be costly.
 */
function looksLikeBot(formData: FormData): boolean {
  const honeypot = formData.get(HONEYPOT_FIELD);
  if (typeof honeypot === "string" && honeypot.trim() !== "") return true;
  const raw = formData.get("startedAt");
  const startedAt = typeof raw === "string" && /^\d{10,16}$/.test(raw) ? Number(raw) : NaN;
  return !(Date.now() - startedAt >= 5_000);
}

/**
 * The client's onboarding form. The token is bound on the page; everything
 * else is untrusted form data: validated, rate-limited, then stored once.
 */
export async function submitOnboardingAction(token: string, _previous: PublicFormState, formData: FormData): Promise<PublicFormState> {
  const unavailable: PublicFormState = { status: "error", message: `This form is temporarily unavailable — please email us at ${siteConfig.email}.` };
  if (!isOnboardingToken(token)) return { status: "error", message: "This onboarding link isn't valid. Please check the link in your email." };
  if (looksLikeBot(formData)) return { status: "success", reference: "received" };

  const { answers, fieldErrors } = parseOnboardingForm(formData);
  if (!answers) return { status: "error", message: "Please check the highlighted fields.", fieldErrors };
  if (!isDatabaseConfigured()) return unavailable;

  try {
    const ipHash = hashIdentifier(getClientIp(await headers()));
    const [byIp, byToken] = await Promise.all([consumeRateLimit(`onboarding:ip:${ipHash}`, 10, 3600), consumeRateLimit(`onboarding:token:${hashIdentifier(token)}`, 10, 3600)]);
    if (!byIp.allowed || !byToken.allowed) {
      const minutes = Math.max(1, Math.ceil(Math.max(byIp.retryAfterSeconds, byToken.retryAfterSeconds) / 60));
      return { status: "error", message: `Too many attempts. Please try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.` };
    }

    const result = await completeOnboarding(token, answers, ipHash);
    if (!result.ok) {
      return result.reason === "already_submitted"
        ? { status: "error", message: "We've already received this form — thank you! Reply to our email if anything has changed." }
        : { status: "error", message: "This onboarding link is no longer active. Please contact us for a new one." };
    }

    const adminPath = `/admin/onboarding/${result.id.toHexString()}`;
    after(async () => {
      await notifyTeamOnce(COLLECTIONS.onboardingRequests, result.id, {
        subject: `Onboarding form received: ${answers.businessName}`,
        heading: `${answers.businessName} filled in the onboarding form`,
        rows: [
          ["Business", answers.businessName],
          ["Client", result.clientName ?? "Not linked to a client"],
          ["Contact", answers.contactName],
          ["Leads go to", answers.leadEmail],
          ["Website", answers.website ?? "—"],
          ["Phone", answers.phone ?? "—"],
        ],
        body: "A paused AI assistant draft was created from the answers. Review it, set it to Active and send the install code.",
        replyTo: answers.leadEmail,
        adminPath,
      });
      await logActivity("website", "onboarding.submitted", `${answers.businessName} submitted the onboarding form`, adminPath);
    });
    return { status: "success" };
  } catch (error) {
    logServerError("[onboarding] submit failed", error);
    return { status: "error", message: `Something went wrong on our side and your answers weren't saved — please try again, or email us at ${siteConfig.email}.` };
  }
}
