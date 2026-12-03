import "server-only";
import { randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { COLLECTIONS } from "../../../db/schema.mjs";
import { requireAdmin } from "@/lib/auth/session";
import type { AssistantStatus, ChatMode, WidgetPosition } from "@/lib/assistant-options";
import { toObjectId } from "./ids";
import { getCollection, type NotificationStatus } from "./mongodb";
import { rateLimitsCollection } from "./mongodb";

/**
 * AI chat assistants ("AI Lead Response" plan) and their conversations.
 *
 * Admin reads and writes check the session here (Data Access Layer). The
 * public widget only uses `findPublicAssistant` and the chat engine in
 * chat.ts, which never expose another assistant's data.
 */

export interface AssistantDocument {
  _id: ObjectId;
  publicId: string;
  clientId: ObjectId | null;
  name: string;
  status: AssistantStatus;
  greeting: string;
  knowledge: string;
  instructions: string;
  quickReplies: string[];
  notifyEmail: string | null;
  allowedOrigins: string[];
  accentColor: string;
  position: WidgetPosition;
  dailyMessageLimit: number;
  createdAt: Date;
  updatedAt: Date;
}

export type AssistantInput = Omit<AssistantDocument, "_id" | "publicId" | "clientId" | "createdAt" | "updatedAt"> & { clientId: string | null };

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  at: Date;
}

export interface ChatLead {
  name: string;
  email: string | null;
  phone: string | null;
  need: string;
  capturedAt: Date;
}

export type BasicStep = "none" | "ask_name" | "ask_contact" | "done";

export interface ConversationDocument {
  _id: ObjectId;
  assistantId: ObjectId;
  key: string;
  messages: ChatMessage[];
  userMessages: number;
  lead: ChatLead | null;
  leadNotificationStatus: NotificationStatus | "none";
  mode: ChatMode;
  basicStep: BasicStep;
  draftName: string | null;
  pageUrl: string | null;
  origin: string | null;
  ipHash: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AssistantItem extends Omit<AssistantDocument, "_id" | "clientId" | "createdAt" | "updatedAt"> {
  id: string;
  clientId: string | null;
  clientName: string | null;
  clientEmail: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssistantStats {
  conversations: number;
  leads: number;
  visitorMessages: number;
}

export interface ConversationSummary {
  id: string;
  createdAt: string;
  updatedAt: string;
  userMessages: number;
  preview: string;
  pageUrl: string | null;
  origin: string | null;
  lead: { name: string; email: string | null; phone: string | null; need: string; capturedAt: string } | null;
  leadNotificationStatus: NotificationStatus | "none";
  mode: ChatMode;
}

export interface ConversationDetail extends ConversationSummary {
  messages: { role: "user" | "assistant"; text: string; at: string }[];
}

export const assistantsCollection = () => getCollection<AssistantDocument>(COLLECTIONS.assistants);
export const conversationsCollection = () => getCollection<ConversationDocument>(COLLECTIONS.chatConversations);

const PUBLIC_ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

export function newPublicId(): string {
  let id = "";
  for (const byte of randomBytes(16)) id += PUBLIC_ID_ALPHABET[byte % PUBLIC_ID_ALPHABET.length];
  return `ast_${id}`;
}

export function isPublicId(value: unknown): value is string {
  return typeof value === "string" && /^ast_[a-z0-9]{16}$/.test(value);
}

/** First day of the current month (UTC): the period for monthly client reports. */
export function startOfMonth(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Rate-limit key for an assistant's daily message budget. */
export function dailyUsageKey(assistantId: ObjectId | string, now = new Date()): string {
  const id = typeof assistantId === "string" ? assistantId : assistantId.toHexString();
  return `chat:day:${id}:${now.toISOString().slice(0, 10)}`;
}

async function clientLookup(ids: ObjectId[]): Promise<Map<string, { name: string; email: string }>> {
  if (ids.length === 0) return new Map();
  const docs = await (await getCollection<{ _id: ObjectId; name: string; email: string }>(COLLECTIONS.clients))
    .find({ _id: { $in: ids } }, { projection: { name: 1, email: 1 } })
    .toArray();
  return new Map(docs.map((d) => [d._id.toHexString(), { name: d.name, email: d.email }]));
}

function toItem(doc: AssistantDocument, client: { name: string; email: string } | undefined): AssistantItem {
  const { _id, clientId, createdAt, updatedAt, ...rest } = doc;
  return {
    ...rest,
    id: _id.toHexString(),
    clientId: clientId?.toHexString() ?? null,
    clientName: client?.name ?? null,
    clientEmail: client?.email ?? null,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

/* ------------------------------------------------------------------ */
/* Admin (session-checked)                                             */
/* ------------------------------------------------------------------ */

export async function listAssistants(filter: { clientId?: string } = {}): Promise<(AssistantItem & { month: AssistantStats })[]> {
  await requireAdmin();
  const query = filter.clientId ? { clientId: toObjectId(filter.clientId) ?? new ObjectId("000000000000000000000000") } : {};
  const docs = await (await assistantsCollection()).find(query).sort({ status: 1, name: 1 }).limit(500).toArray();
  const clients = await clientLookup(docs.flatMap((d) => (d.clientId ? [d.clientId] : [])));
  const stats = await statsByAssistant(docs.map((d) => d._id), startOfMonth());
  return docs.map((d) => ({ ...toItem(d, d.clientId ? clients.get(d.clientId.toHexString()) : undefined), month: stats.get(d._id.toHexString()) ?? { conversations: 0, leads: 0, visitorMessages: 0 } }));
}

export async function getAssistant(id: string): Promise<AssistantItem | null> {
  await requireAdmin();
  const _id = toObjectId(id);
  if (!_id) return null;
  const doc = await (await assistantsCollection()).findOne({ _id });
  if (!doc) return null;
  const clients = await clientLookup(doc.clientId ? [doc.clientId] : []);
  return toItem(doc, doc.clientId ? clients.get(doc.clientId.toHexString()) : undefined);
}

/** Active assistants for the "assistant on my website" setting. */
export async function listAssistantOptions(): Promise<{ publicId: string; name: string; status: AssistantStatus }[]> {
  await requireAdmin();
  const docs = await (await assistantsCollection()).find({}, { projection: { publicId: 1, name: 1, status: 1 } }).sort({ name: 1 }).limit(500).toArray();
  return docs.map((d) => ({ publicId: d.publicId, name: d.name, status: d.status }));
}

async function resolveClientId(clientId: string | null): Promise<ObjectId | null | false> {
  if (!clientId) return null;
  const _id = toObjectId(clientId);
  if (!_id) return false;
  const exists = await (await getCollection(COLLECTIONS.clients)).countDocuments({ _id }, { limit: 1 });
  return exists ? _id : false;
}

export type SaveAssistantResult = { ok: true; id: string } | { ok: false; error: string };

export async function createAssistant(input: AssistantInput): Promise<SaveAssistantResult> {
  await requireAdmin("admin");
  const clientId = await resolveClientId(input.clientId);
  if (clientId === false) return { ok: false, error: "That client no longer exists." };
  const id = await insertAssistant({ ...input, clientId });
  return { ok: true, id: id.toHexString() };
}

/**
 * Inserts an assistant with a fresh public id. No session check: callers are
 * `createAssistant` (admin) and the onboarding form, which validate first.
 */
export async function insertAssistant(input: Omit<AssistantDocument, "_id" | "publicId" | "createdAt" | "updatedAt">): Promise<ObjectId> {
  const now = new Date();
  const collection = await assistantsCollection();
  for (let attempt = 0; ; attempt++) {
    const doc: AssistantDocument = { ...input, _id: new ObjectId(), publicId: newPublicId(), createdAt: now, updatedAt: now };
    try {
      await collection.insertOne(doc);
      return doc._id;
    } catch (error) {
      // A duplicate public id is practically impossible; retry with a new one just in case.
      if ((error as { code?: number }).code !== 11000 || attempt >= 3) throw error;
    }
  }
}

/** Active / Paused switch (the quick "Activate" button after onboarding). */
export async function setAssistantStatus(id: string, status: AssistantStatus): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  await requireAdmin("admin");
  const _id = toObjectId(id);
  if (!_id) return { ok: false, error: "This assistant no longer exists." };
  const doc = await (await assistantsCollection()).findOneAndUpdate({ _id }, { $set: { status, updatedAt: new Date() } }, { returnDocument: "after" });
  return doc ? { ok: true, name: doc.name } : { ok: false, error: "This assistant no longer exists." };
}

export async function updateAssistant(id: string, input: AssistantInput): Promise<SaveAssistantResult> {
  await requireAdmin("admin");
  const _id = toObjectId(id);
  if (!_id) return { ok: false, error: "This assistant no longer exists." };
  const clientId = await resolveClientId(input.clientId);
  if (clientId === false) return { ok: false, error: "That client no longer exists." };
  const result = await (await assistantsCollection()).updateOne({ _id }, { $set: { ...input, clientId, updatedAt: new Date() } });
  return result.matchedCount === 1 ? { ok: true, id } : { ok: false, error: "This assistant no longer exists." };
}

/** Deletes the assistant, its chat history and its portal link. The embed code stops working immediately. */
export async function deleteAssistant(id: string): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  await requireAdmin("admin");
  const _id = toObjectId(id);
  if (!_id) return { ok: false, error: "Invalid assistant." };
  const doc = await (await assistantsCollection()).findOneAndDelete({ _id });
  if (!doc) return { ok: false, error: "This assistant no longer exists." };
  await (await conversationsCollection()).deleteMany({ assistantId: _id });
  // The client's portal link stops working with the assistant.
  await (await getCollection(COLLECTIONS.portalLinks)).deleteMany({ assistantId: _id });
  return { ok: true, name: doc.name };
}

async function statsByAssistant(ids: ObjectId[], since: Date): Promise<Map<string, AssistantStats>> {
  if (ids.length === 0) return new Map();
  const rows = await (await conversationsCollection())
    .aggregate<{ _id: ObjectId; conversations: number; leads: number; visitorMessages: number }>([
      { $match: { assistantId: { $in: ids }, createdAt: { $gte: since }, userMessages: { $gt: 0 } } },
      {
        $group: {
          _id: "$assistantId",
          conversations: { $sum: 1 },
          leads: { $sum: { $cond: [{ $eq: [{ $type: "$lead" }, "object"] }, 1, 0] } },
          visitorMessages: { $sum: "$userMessages" },
        },
      },
    ])
    .toArray();
  return new Map(rows.map((r) => [r._id.toHexString(), { conversations: r.conversations, leads: r.leads, visitorMessages: r.visitorMessages }]));
}

export async function getAssistantStats(id: string, since: Date): Promise<AssistantStats> {
  await requireAdmin();
  const _id = toObjectId(id);
  if (!_id) return { conversations: 0, leads: 0, visitorMessages: 0 };
  return (await statsByAssistant([_id], since)).get(id) ?? { conversations: 0, leads: 0, visitorMessages: 0 };
}

/** Visitor messages answered today (counts against the daily limit). */
export async function getTodayUsage(id: string): Promise<number> {
  await requireAdmin();
  const doc = await (await rateLimitsCollection()).findOne({ _id: dailyUsageKey(id) });
  return doc && doc.expiresAt.getTime() > Date.now() ? doc.count : 0;
}

function toSummary(doc: ConversationDocument): ConversationSummary {
  const firstUser = doc.messages.find((m) => m.role === "user");
  return {
    id: doc._id.toHexString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
    userMessages: doc.userMessages,
    preview: (firstUser?.text ?? "").slice(0, 140),
    pageUrl: doc.pageUrl,
    origin: doc.origin,
    lead: doc.lead ? { ...doc.lead, capturedAt: doc.lead.capturedAt.toISOString() } : null,
    leadNotificationStatus: doc.leadNotificationStatus,
    mode: doc.mode,
  };
}

export async function listConversations(assistantId: string, { leadsOnly = false, limit = 50 }: { leadsOnly?: boolean; limit?: number } = {}): Promise<ConversationSummary[]> {
  await requireAdmin();
  const _id = toObjectId(assistantId);
  if (!_id) return [];
  const query = leadsOnly ? { assistantId: _id, lead: { $type: "object" as const } } : { assistantId: _id, userMessages: { $gt: 0 } };
  const docs = await (await conversationsCollection())
    .find(query, { projection: { messages: { $slice: 4 } } })
    .sort(leadsOnly ? { "lead.capturedAt": -1 } : { updatedAt: -1 })
    .limit(Math.min(200, limit))
    .toArray();
  return docs.map(toSummary);
}

export async function getConversation(assistantId: string, conversationId: string): Promise<ConversationDetail | null> {
  await requireAdmin();
  const aId = toObjectId(assistantId);
  const cId = toObjectId(conversationId);
  if (!aId || !cId) return null;
  const doc = await (await conversationsCollection()).findOne({ _id: cId, assistantId: aId });
  if (!doc) return null;
  return { ...toSummary(doc), messages: doc.messages.map((m) => ({ role: m.role, text: m.text, at: m.at.toISOString() })) };
}

/** Chat leads across all assistants since a date (dashboard tile). */
export async function countChatLeadsSince(since: Date): Promise<number> {
  await requireAdmin();
  return (await conversationsCollection()).countDocuments({ "lead.capturedAt": { $gte: since } });
}

/* ------------------------------------------------------------------ */
/* Public (widget) — no session                                        */
/* ------------------------------------------------------------------ */

/** Looks up an active assistant by its public id. Paused or unknown ids return null. */
export async function findPublicAssistant(publicId: string): Promise<AssistantDocument | null> {
  if (!isPublicId(publicId)) return null;
  return (await assistantsCollection()).findOne({ publicId, status: "active" });
}
