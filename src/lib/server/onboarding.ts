import "server-only";
import { ObjectId } from "mongodb";
import { COLLECTIONS } from "../../../db/schema.mjs";
import { requireAdmin } from "@/lib/auth/session";
import { ASSISTANT_DEFAULTS, ASSISTANT_LIMITS, isHexColor, toOrigin } from "@/lib/assistant-options";
import { ONBOARDING_LIMITS, type OnboardingAnswers, type OnboardingPrefill, type OnboardingStatus } from "@/lib/onboarding-options";
import { cleanText, normalizeEmail, normalizePhone, normalizeWebsite } from "@/lib/sanitize";
import { assistantsCollection, insertAssistant, type AssistantDocument } from "./assistants";
import { clientsCollection } from "./clients";
import { randomToken, toObjectId } from "./ids";
import { getCollection, type NotificationStatus } from "./mongodb";

/**
 * Client onboarding: after a deal the admin sends the client a private link
 * (/onboarding/<token>). The client fills in their business details once;
 * that creates a paused AI assistant draft with the details as its knowledge,
 * and the team gets an email to review and switch it on.
 */

export interface OnboardingDocument {
  _id: ObjectId;
  token: string;
  clientId: ObjectId | null;
  status: OnboardingStatus;
  prefill: OnboardingPrefill;
  answers: OnboardingAnswers | null;
  assistantId: ObjectId | null;
  notificationStatus: NotificationStatus | "none";
  ipHash: string | null;
  createdBy: string;
  submittedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface OnboardingItem {
  id: string;
  token: string;
  clientId: string | null;
  clientName: string | null;
  status: OnboardingStatus;
  prefill: OnboardingPrefill;
  answers: OnboardingAnswers | null;
  assistantId: string | null;
  assistantName: string | null;
  assistantStatus: AssistantDocument["status"] | null;
  notificationStatus: OnboardingDocument["notificationStatus"];
  createdBy: string;
  submittedAt: string | null;
  createdAt: string;
}

export const onboardingCollection = () => getCollection<OnboardingDocument>(COLLECTIONS.onboardingRequests);

export function isOnboardingToken(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{40}$/.test(value);
}

export function onboardingPath(token: string): string {
  return `/onboarding/${token}`;
}

/* ------------------------------------------------------------------ */
/* Form → answers → assistant draft (pure)                             */
/* ------------------------------------------------------------------ */

export function parseOnboardingForm(formData: FormData): { answers?: OnboardingAnswers; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};
  const businessName = cleanText(formData.get("businessName"));
  const websiteRaw = cleanText(formData.get("website"));
  const contactName = cleanText(formData.get("contactName"));
  const phoneRaw = cleanText(formData.get("phone"));
  const services = cleanText(formData.get("services"), { multiline: true });
  const serviceArea = cleanText(formData.get("serviceArea"), { multiline: true });
  const hours = cleanText(formData.get("hours"), { multiline: true });
  const faqs = cleanText(formData.get("faqs"), { multiline: true });
  const leadEmailRaw = cleanText(formData.get("leadEmail"));
  const brandColorRaw = cleanText(formData.get("brandColor")) || ASSISTANT_DEFAULTS.accentColor;
  const notes = cleanText(formData.get("notes"), { multiline: true });

  const website = websiteRaw ? normalizeWebsite(websiteRaw) : null;
  const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
  const leadEmail = normalizeEmail(leadEmailRaw);

  const L = ONBOARDING_LIMITS;
  if (businessName.length < 2 || businessName.length > L.businessName) fieldErrors.businessName = `Enter your business name (2–${L.businessName} characters).`;
  if (websiteRaw && (!website || website.length > L.website)) fieldErrors.website = "Enter your website address, e.g. mikesplumbing.com";
  if (contactName.length < 2 || contactName.length > L.contactName) fieldErrors.contactName = "Enter your name.";
  if (phoneRaw && !phone) fieldErrors.phone = "Enter a phone number with the country code, e.g. +1 555 123 4567";
  if (services.length < 10) fieldErrors.services = "List your main services (and prices if you like).";
  else if (services.length > L.services) fieldErrors.services = `Please keep this under ${L.services.toLocaleString("en-US")} characters.`;
  if (serviceArea.length < 2) fieldErrors.serviceArea = "Which cities or areas do you cover?";
  else if (serviceArea.length > L.serviceArea) fieldErrors.serviceArea = `Please keep this under ${L.serviceArea} characters.`;
  if (hours.length < 2) fieldErrors.hours = "When are you open?";
  else if (hours.length > L.hours) fieldErrors.hours = `Please keep this under ${L.hours} characters.`;
  if (faqs.length > L.faqs) fieldErrors.faqs = `Please keep this under ${L.faqs.toLocaleString("en-US")} characters.`;
  if (!leadEmail) fieldErrors.leadEmail = "Enter the email address where new leads should go.";
  if (!isHexColor(brandColorRaw)) fieldErrors.brandColor = "Choose a colour.";
  if (notes.length > L.notes) fieldErrors.notes = `Please keep this under ${L.notes.toLocaleString("en-US")} characters.`;

  if (Object.keys(fieldErrors).length > 0 || !leadEmail) return { fieldErrors };
  return {
    fieldErrors,
    answers: { businessName, website, contactName, phone, services, serviceArea, hours, faqs, leadEmail, brandColor: brandColorRaw.toLowerCase(), notes },
  };
}

/** The assistant's knowledge text, in the same layout as the admin's knowledge template. */
export function buildKnowledge(a: OnboardingAnswers): string {
  const contact = [a.phone && `phone ${a.phone}`, a.website && `website ${a.website}`].filter(Boolean).join(", ");
  const parts = [
    `About us: ${a.businessName}${a.website ? ` (${a.website})` : ""}`,
    `Services and prices:\n${a.services}`,
    `Service area: ${a.serviceArea}`,
    `Opening hours: ${a.hours}`,
    contact && `Contact: ${contact}`,
    a.faqs && `FAQs:\n${a.faqs}`,
    a.notes && `Other notes:\n${a.notes}`,
  ].filter(Boolean);
  return parts.join("\n\n").slice(0, ASSISTANT_LIMITS.knowledge);
}

/** A paused assistant built from the answers, ready for the admin to review. */
export function buildAssistantDraft(a: OnboardingAnswers, clientId: ObjectId | null): Omit<AssistantDocument, "_id" | "publicId" | "createdAt" | "updatedAt"> {
  const greeting = `Hi there! 👋 Welcome to ${a.businessName}. How can we help you today?`;
  const origin = a.website ? toOrigin(a.website) : null;
  return {
    clientId,
    name: a.businessName.slice(0, ASSISTANT_LIMITS.name),
    status: "paused",
    greeting: greeting.length <= ASSISTANT_LIMITS.greeting ? greeting : ASSISTANT_DEFAULTS.greeting,
    knowledge: buildKnowledge(a),
    instructions: "",
    quickReplies: [...ASSISTANT_DEFAULTS.quickReplies],
    notifyEmail: a.leadEmail,
    allowedOrigins: origin ? [origin] : [],
    accentColor: a.brandColor,
    position: ASSISTANT_DEFAULTS.position,
    dailyMessageLimit: ASSISTANT_DEFAULTS.dailyMessageLimit,
  };
}

/* ------------------------------------------------------------------ */
/* Admin (session-checked)                                             */
/* ------------------------------------------------------------------ */

async function toItems(docs: OnboardingDocument[]): Promise<OnboardingItem[]> {
  const clientIds = docs.flatMap((d) => (d.clientId ? [d.clientId] : []));
  const assistantIds = docs.flatMap((d) => (d.assistantId ? [d.assistantId] : []));
  const [clients, assistants] = await Promise.all([
    clientIds.length ? (await clientsCollection()).find({ _id: { $in: clientIds } }, { projection: { name: 1 } }).toArray() : [],
    assistantIds.length ? (await assistantsCollection()).find({ _id: { $in: assistantIds } }, { projection: { name: 1, status: 1 } }).toArray() : [],
  ]);
  const clientName = new Map(clients.map((c) => [c._id.toHexString(), c.name]));
  const assistant = new Map(assistants.map((a) => [a._id.toHexString(), a]));
  return docs.map((d) => {
    const a = d.assistantId ? assistant.get(d.assistantId.toHexString()) : undefined;
    return {
      id: d._id.toHexString(),
      token: d.token,
      clientId: d.clientId?.toHexString() ?? null,
      clientName: d.clientId ? (clientName.get(d.clientId.toHexString()) ?? null) : null,
      status: d.status,
      prefill: d.prefill,
      answers: d.answers,
      // A deleted assistant reads as "no assistant".
      assistantId: a ? a._id.toHexString() : null,
      assistantName: a?.name ?? null,
      assistantStatus: a?.status ?? null,
      notificationStatus: d.notificationStatus,
      createdBy: d.createdBy,
      submittedAt: d.submittedAt?.toISOString() ?? null,
      createdAt: d.createdAt.toISOString(),
    };
  });
}

export async function listOnboardingRequests(filter: { clientId?: string } = {}): Promise<OnboardingItem[]> {
  await requireAdmin();
  const query = filter.clientId ? { clientId: toObjectId(filter.clientId) ?? new ObjectId("000000000000000000000000") } : {};
  const docs = await (await onboardingCollection()).find(query).sort({ createdAt: -1 }).limit(300).toArray();
  return toItems(docs);
}

export async function getOnboardingRequest(id: string): Promise<OnboardingItem | null> {
  await requireAdmin();
  const _id = toObjectId(id);
  if (!_id) return null;
  const doc = await (await onboardingCollection()).findOne({ _id });
  return doc ? ((await toItems([doc]))[0] ?? null) : null;
}

export async function countOpenOnboarding(): Promise<{ open: number; submittedPaused: number }> {
  await requireAdmin();
  const collection = await onboardingCollection();
  const [open, submitted] = await Promise.all([
    collection.countDocuments({ status: "open" }),
    collection.find({ status: "submitted", assistantId: { $type: "objectId" } }, { projection: { assistantId: 1 } }).limit(500).toArray(),
  ]);
  const ids = submitted.flatMap((d) => (d.assistantId ? [d.assistantId] : []));
  const submittedPaused = ids.length ? await (await assistantsCollection()).countDocuments({ _id: { $in: ids }, status: "paused" }) : 0;
  return { open, submittedPaused };
}

export type CreateOnboardingResult = { ok: true; id: string; token: string } | { ok: false; error: string };

/** New private link. With a client, the form is pre-filled from the client record. */
export async function createOnboardingRequest(input: { clientId: string | null; businessName: string }, actor: string): Promise<CreateOnboardingResult> {
  await requireAdmin("admin");
  let clientId: ObjectId | null = null;
  const prefill: OnboardingPrefill = { businessName: input.businessName.slice(0, ONBOARDING_LIMITS.businessName), website: "", contactName: "", email: "" };
  if (input.clientId) {
    clientId = toObjectId(input.clientId);
    const client = clientId ? await (await clientsCollection()).findOne({ _id: clientId }) : null;
    if (!client || !clientId) return { ok: false, error: "That client no longer exists." };
    prefill.businessName ||= client.name.slice(0, ONBOARDING_LIMITS.businessName);
    prefill.website = (client.website ?? "").slice(0, ONBOARDING_LIMITS.website);
    prefill.contactName = client.contactName.slice(0, ONBOARDING_LIMITS.contactName);
    prefill.email = client.email.slice(0, 254);
  }
  const now = new Date();
  const doc: OnboardingDocument = {
    _id: new ObjectId(),
    token: randomToken(20),
    clientId,
    status: "open",
    prefill,
    answers: null,
    assistantId: null,
    notificationStatus: "none",
    ipHash: null,
    createdBy: actor.slice(0, 254),
    submittedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await (await onboardingCollection()).insertOne(doc);
  return { ok: true, id: doc._id.toHexString(), token: doc.token };
}

/** Cancels an unanswered link: the client then sees "link no longer active". */
export async function cancelOnboardingRequest(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireAdmin("admin");
  const _id = toObjectId(id);
  if (!_id) return { ok: false, error: "Invalid onboarding link." };
  const result = await (await onboardingCollection()).updateOne({ _id, status: "open" }, { $set: { status: "cancelled", updatedAt: new Date() } });
  return result.modifiedCount === 1 ? { ok: true } : { ok: false, error: "Only links that haven't been filled in can be cancelled." };
}

/* ------------------------------------------------------------------ */
/* Public (the client's link) — no session                             */
/* ------------------------------------------------------------------ */

export type PublicOnboarding = { status: "open"; prefill: OnboardingPrefill } | { status: "submitted"; businessName: string };

/** What the link shows. Unknown and cancelled links return null (404). */
export async function findPublicOnboarding(token: string): Promise<PublicOnboarding | null> {
  if (!isOnboardingToken(token)) return null;
  const doc = await (await onboardingCollection()).findOne({ token }, { projection: { status: 1, prefill: 1, answers: 1 } });
  if (!doc || doc.status === "cancelled") return null;
  if (doc.status === "submitted") return { status: "submitted", businessName: doc.answers?.businessName ?? doc.prefill.businessName };
  return { status: "open", prefill: doc.prefill };
}

export type CompleteOnboardingResult = { ok: true; id: ObjectId; assistantId: ObjectId; clientName: string | null } | { ok: false; reason: "not_found" | "already_submitted" };

/**
 * Saves the answers once and creates the paused assistant draft. The
 * open → submitted switch is atomic, so a double submit can't create two
 * assistants: the loser's draft is removed again.
 */
export async function completeOnboarding(token: string, answers: OnboardingAnswers, ipHash: string | null): Promise<CompleteOnboardingResult> {
  if (!isOnboardingToken(token)) return { ok: false, reason: "not_found" };
  const collection = await onboardingCollection();
  const request = await collection.findOne({ token });
  if (!request || request.status === "cancelled") return { ok: false, reason: "not_found" };
  if (request.status === "submitted") return { ok: false, reason: "already_submitted" };

  const client = request.clientId ? await (await clientsCollection()).findOne({ _id: request.clientId }, { projection: { name: 1 } }) : null;
  const assistantId = await insertAssistant(buildAssistantDraft(answers, client?._id ?? null));
  const now = new Date();
  const claimed = await collection.updateOne(
    { _id: request._id, status: "open" },
    { $set: { status: "submitted", answers, assistantId, ipHash, submittedAt: now, notificationStatus: "pending", updatedAt: now } },
  );
  if (claimed.modifiedCount !== 1) {
    await (await assistantsCollection()).deleteOne({ _id: assistantId });
    const current = await collection.findOne({ _id: request._id }, { projection: { status: 1 } });
    return { ok: false, reason: current?.status === "submitted" ? "already_submitted" : "not_found" };
  }
  return { ok: true, id: request._id, assistantId, clientName: client?.name ?? null };
}
