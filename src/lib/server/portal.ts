import "server-only";
import { ObjectId } from "mongodb";
import { COLLECTIONS } from "../../../db/schema.mjs";
import { requireAdmin } from "@/lib/auth/session";
import { assistantsCollection, conversationsCollection, startOfMonth, type AssistantStats, type ConversationDocument } from "./assistants";
import { randomToken, toObjectId } from "./ids";
import { getCollection } from "./mongodb";

/**
 * Read-only client portal: each assistant can have one private link
 * (/portal/<token>) where the client sees their own chats and leads. No login.
 * Every public read is scoped by the assistant id resolved from the token, so
 * a link can never show another client's data. Making a new link replaces the
 * token, so the old link stops working at once.
 */

export interface PortalLinkDocument {
  _id: ObjectId;
  assistantId: ObjectId;
  token: string;
  createdBy: string;
  createdAt: Date;
}

export const portalLinksCollection = () => getCollection<PortalLinkDocument>(COLLECTIONS.portalLinks);

export function isPortalToken(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{40}$/.test(value);
}

export function portalPath(token: string): string {
  return `/portal/${token}`;
}

/* ------------------------------------------------------------------ */
/* Admin (session-checked)                                             */
/* ------------------------------------------------------------------ */

export async function getPortalLink(assistantId: string): Promise<{ token: string; createdAt: string } | null> {
  await requireAdmin();
  const _id = toObjectId(assistantId);
  if (!_id) return null;
  const doc = await (await portalLinksCollection()).findOne({ assistantId: _id });
  return doc ? { token: doc.token, createdAt: doc.createdAt.toISOString() } : null;
}

/** Creates the assistant's portal link, or replaces it (the old link stops working). */
export async function rotatePortalLink(assistantId: string, actor: string): Promise<{ ok: true; token: string; replaced: boolean } | { ok: false; error: string }> {
  await requireAdmin("admin");
  const _id = toObjectId(assistantId);
  if (!_id) return { ok: false, error: "This assistant no longer exists." };
  const exists = await (await assistantsCollection()).countDocuments({ _id }, { limit: 1 });
  if (!exists) return { ok: false, error: "This assistant no longer exists." };
  const token = randomToken(20);
  const result = await (await portalLinksCollection()).updateOne(
    { assistantId: _id },
    { $set: { token, createdBy: actor.slice(0, 254), createdAt: new Date() }, $setOnInsert: { _id: new ObjectId(), assistantId: _id } },
    { upsert: true },
  );
  return { ok: true, token, replaced: result.matchedCount === 1 };
}

/* ------------------------------------------------------------------ */
/* Public (the client's link) — no session                             */
/* ------------------------------------------------------------------ */

export interface PortalAssistant {
  assistantId: ObjectId;
  name: string;
  status: "active" | "paused";
  notifyEmail: string | null;
}

/** Resolves a portal token to its assistant. Unknown or replaced tokens return null. */
export async function findPortal(token: string): Promise<PortalAssistant | null> {
  if (!isPortalToken(token)) return null;
  const link = await (await portalLinksCollection()).findOne({ token });
  if (!link) return null;
  const assistant = await (await assistantsCollection()).findOne({ _id: link.assistantId }, { projection: { name: 1, status: 1, notifyEmail: 1 } });
  return assistant ? { assistantId: assistant._id, name: assistant.name, status: assistant.status, notifyEmail: assistant.notifyEmail } : null;
}

export interface PortalLead {
  conversationId: string;
  name: string;
  email: string | null;
  phone: string | null;
  need: string;
  capturedAt: string;
}

export interface PortalChat {
  id: string;
  preview: string;
  userMessages: number;
  hasLead: boolean;
  leadName: string | null;
  startedAt: string;
  updatedAt: string;
}

export interface PortalTranscript {
  id: string;
  startedAt: string;
  lead: Omit<PortalLead, "conversationId"> | null;
  messages: { role: "user" | "assistant"; text: string; at: string }[];
}

/** This month's counts (UTC calendar month), the same numbers as the admin's monthly report. */
export async function getPortalMonthStats(assistantId: ObjectId, now = new Date()): Promise<AssistantStats & { since: string }> {
  const since = startOfMonth(now);
  const [row] = await (await conversationsCollection())
    .aggregate<{ conversations: number; leads: number; visitorMessages: number }>([
      { $match: { assistantId, createdAt: { $gte: since }, userMessages: { $gt: 0 } } },
      {
        $group: {
          _id: null,
          conversations: { $sum: 1 },
          leads: { $sum: { $cond: [{ $eq: [{ $type: "$lead" }, "object"] }, 1, 0] } },
          visitorMessages: { $sum: "$userMessages" },
        },
      },
    ])
    .toArray();
  return { conversations: row?.conversations ?? 0, leads: row?.leads ?? 0, visitorMessages: row?.visitorMessages ?? 0, since: since.toISOString() };
}

/**
 * The lead's request. AI chats save a summary; the scripted flow doesn't, so
 * the visitor's first message (what they asked for) is shown instead.
 */
function toLead(doc: Pick<ConversationDocument, "_id" | "lead" | "messages">): PortalLead | null {
  if (!doc.lead) return null;
  const need = doc.lead.need || (doc.messages.find((m) => m.role === "user")?.text ?? "").slice(0, 1500);
  return { conversationId: doc._id.toHexString(), name: doc.lead.name, email: doc.lead.email, phone: doc.lead.phone, need, capturedAt: doc.lead.capturedAt.toISOString() };
}

export async function listPortalLeads(assistantId: ObjectId, limit = 100): Promise<PortalLead[]> {
  const docs = await (await conversationsCollection())
    .find({ assistantId, lead: { $type: "object" } }, { projection: { lead: 1, messages: { $slice: 2 } } })
    .sort({ "lead.capturedAt": -1 })
    .limit(Math.min(limit, 5000))
    .toArray();
  return docs.flatMap((d) => toLead(d) ?? []);
}

export async function countPortalLeads(assistantId: ObjectId): Promise<number> {
  return (await conversationsCollection()).countDocuments({ assistantId, lead: { $type: "object" } });
}

export async function listPortalChats(assistantId: ObjectId, limit = 50): Promise<PortalChat[]> {
  const docs = await (await conversationsCollection())
    .find({ assistantId, userMessages: { $gt: 0 } }, { projection: { messages: { $slice: 4 }, userMessages: 1, lead: 1, createdAt: 1, updatedAt: 1 } })
    .sort({ updatedAt: -1 })
    .limit(Math.min(limit, 200))
    .toArray();
  return docs.map((d) => ({
    id: d._id.toHexString(),
    preview: (d.messages.find((m) => m.role === "user")?.text ?? "").slice(0, 160),
    userMessages: d.userMessages,
    hasLead: Boolean(d.lead),
    leadName: d.lead?.name ?? null,
    startedAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  }));
}

/** One chat of this assistant only: another assistant's conversation id returns null. */
export async function getPortalTranscript(assistantId: ObjectId, conversationId: string): Promise<PortalTranscript | null> {
  const _id = toObjectId(conversationId);
  if (!_id) return null;
  const doc = await (await conversationsCollection()).findOne({ _id, assistantId, userMessages: { $gt: 0 } });
  if (!doc) return null;
  const lead = toLead(doc);
  return {
    id: doc._id.toHexString(),
    startedAt: doc.createdAt.toISOString(),
    lead: lead && { name: lead.name, email: lead.email, phone: lead.phone, need: lead.need, capturedAt: lead.capturedAt },
    messages: doc.messages.map((m) => ({ role: m.role, text: m.text, at: m.at.toISOString() })),
  };
}
