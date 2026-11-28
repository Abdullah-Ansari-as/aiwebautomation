import "server-only";
import { randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { ASSISTANT_LIMITS, type ChatMode } from "@/lib/assistant-options";
import { cleanText, normalizeEmail, normalizePhone } from "@/lib/sanitize";
import { AiUnavailableError, generateAssistantReply, isAiConfigured, type LeadToolInput } from "./ai-assistant";
import { conversationsCollection, dailyUsageKey, type AssistantDocument, type BasicStep, type ChatLead, type ConversationDocument } from "./assistants";
import { logServerError } from "./log";
import { consumeRateLimit } from "./rate-limit";
import { hashIdentifier } from "./secrets";

/**
 * The chat engine behind the website widget: stores the conversation, gets
 * a reply (Claude when configured and within the daily budget, otherwise a
 * scripted lead-capture flow) and records the visitor's contact details.
 */

export interface ChatInput {
  assistant: AssistantDocument;
  conversationKey: string | null;
  message: unknown;
  pageUrl: string | null;
  origin: string | null;
  ip: string;
}

export type ChatResult =
  | { ok: true; conversationKey: string; conversationId: string; reply: string; mode: ChatMode; leadCaptured: boolean; notifyLead: boolean }
  | { ok: false; status: 400 | 429; error: string; retryAfterSeconds?: number };

/** Visitor messages per IP: generous for a real conversation, tight for scripts. */
const IP_LIMIT = { count: 30, windowSeconds: 10 * 60 };
const MAX_STORED_MESSAGES = 120;

export function isConversationKey(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{32,64}$/.test(value);
}

function newConversationKey(): string {
  return randomBytes(24).toString("base64url");
}

/* ------------------------------------------------------------------ */
/* Contact details                                                     */
/* ------------------------------------------------------------------ */

const EMAIL_IN_TEXT = /[^\s@<>()[\],;:"']+@[^\s@<>()[\],;:"']+\.[a-z]{2,}/i;
const PHONE_IN_TEXT = /\+?\d[\d\s().-]{5,22}\d/;

/** Finds an email address and/or phone number inside a free-text message. */
export function extractContact(text: string): { email: string | null; phone: string | null } {
  const email = normalizeEmail(text.match(EMAIL_IN_TEXT)?.[0] ?? "");
  const withoutEmail = email ? text.replace(EMAIL_IN_TEXT, " ") : text;
  const phone = normalizePhone(withoutEmail.match(PHONE_IN_TEXT)?.[0] ?? "");
  return { email, phone };
}

/** "Hi, I'm Mike Johnson!" → "Mike Johnson". */
export function extractName(text: string): string {
  const withoutContact = text.replace(EMAIL_IN_TEXT, " ").replace(PHONE_IN_TEXT, " ");
  const name = withoutContact
    .replace(/^\s*(hi|hello|hey)[,!.\s]+/i, "")
    .replace(/^\s*(my name is|my name's|i am|i'm|im|this is|it's|its|name:?)\s+/i, "")
    .replace(/[.!,;:]+\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return name.slice(0, 60);
}

/** Validates what Claude passed to save_lead and merges it with what we already have. */
export function mergeLead(existing: ChatLead | null, input: LeadToolInput, now = new Date()): { lead: ChatLead } | { error: string } {
  const name = cleanText(input.name).slice(0, 120) || existing?.name || "";
  const rawEmail = cleanText(input.email);
  const rawPhone = cleanText(input.phone);
  const email = rawEmail ? normalizeEmail(rawEmail) : null;
  const phone = rawPhone ? normalizePhone(rawPhone) : null;
  if (rawEmail && !email && !phone && !existing?.phone) return { error: "Not saved: that email address doesn't look valid. Ask the visitor to check it." };
  if (rawPhone && !phone && !email && !existing?.email) return { error: "Not saved: that phone number doesn't look valid. Ask for it with the country code." };
  const merged: ChatLead = {
    name,
    email: email ?? existing?.email ?? null,
    phone: phone ?? existing?.phone ?? null,
    need: (cleanText(input.need, { multiline: true }) || existing?.need || "").slice(0, 1500),
    capturedAt: existing?.capturedAt ?? now,
  };
  if (!merged.name) return { error: "Not saved: the visitor's name is missing. Ask for their name first." };
  if (!merged.email && !merged.phone) return { error: "Not saved: a phone number or email address is needed. Ask for one." };
  return { lead: merged };
}

/* ------------------------------------------------------------------ */
/* Scripted flow (no AI, AI unavailable, or daily budget used up)      */
/* ------------------------------------------------------------------ */

interface BasicOutcome {
  reply: string;
  step: BasicStep;
  draftName?: string | null;
  lead?: ChatLead;
}

export function basicReply(conversation: Pick<ConversationDocument, "basicStep" | "draftName" | "lead">, message: string, businessName: string, apology = false): BasicOutcome {
  const now = new Date();
  const contact = extractContact(message);
  const lead = conversation.lead;

  if (lead || conversation.basicStep === "done") {
    if (!lead) return { reply: "Thanks! The team will be in touch soon.", step: "done" };
    const need = `${lead.need}\n${message}`.trim().slice(0, 1500);
    return {
      reply: "Thanks, I've added that to your request. The team will be in touch soon.",
      step: "done",
      lead: { ...lead, need, email: lead.email ?? contact.email, phone: lead.phone ?? contact.phone },
    };
  }

  if (conversation.basicStep === "ask_name") {
    const name = extractName(message);
    if (name.length < 2) return { reply: "Sorry, I didn't catch that. What's your name?", step: "ask_name" };
    if (contact.email || contact.phone) {
      return {
        reply: `Thanks, ${name}! The ${businessName} team will get back to you as soon as possible. Is there anything else you'd like to add?`,
        step: "done",
        draftName: null,
        lead: { name, ...contact, need: "", capturedAt: now },
      };
    }
    return { reply: `Nice to meet you, ${name}! What's the best phone number or email to reach you?`, step: "ask_contact", draftName: name };
  }

  if (conversation.basicStep === "ask_contact") {
    if (!contact.email && !contact.phone) {
      return { reply: "Sorry, I couldn't find a phone number or email in that. Could you type it again? For example +1 555 123 4567 or name@example.com.", step: "ask_contact" };
    }
    const name = conversation.draftName || "Website visitor";
    return {
      reply: `Thanks, ${name}! The ${businessName} team will get back to you as soon as possible. Is there anything else you'd like to add?`,
      step: "done",
      draftName: null,
      lead: { name, ...contact, need: "", capturedAt: now },
    };
  }

  // First message: keep it as the visitor's request and start collecting details.
  const opener = apology ? "Sorry, I can't look that up right now, but I'll make sure the team gets your message." : `Thanks for your message! I'll pass it on to the ${businessName} team so they can help you personally.`;
  return { reply: `${opener} What's your name?`, step: "ask_name" };
}

/* ------------------------------------------------------------------ */
/* Main entry                                                          */
/* ------------------------------------------------------------------ */

export async function handleChatMessage(input: ChatInput): Promise<ChatResult> {
  const { assistant } = input;
  const message = cleanText(input.message, { multiline: true });
  if (!message) return { ok: false, status: 400, error: "Please type a message." };
  if (message.length > ASSISTANT_LIMITS.message) return { ok: false, status: 400, error: `Please keep messages under ${ASSISTANT_LIMITS.message} characters.` };

  const ipHash = hashIdentifier(input.ip);
  const byIp = await consumeRateLimit(`chat:ip:${ipHash}`, IP_LIMIT.count, IP_LIMIT.windowSeconds);
  if (!byIp.allowed) return { ok: false, status: 429, error: "You're sending messages very quickly. Please wait a moment and try again.", retryAfterSeconds: byIp.retryAfterSeconds };

  const collection = await conversationsCollection();
  const now = new Date();

  // Continue the visitor's conversation, or start a new one.
  let conversation = isConversationKey(input.conversationKey) ? await collection.findOne({ key: input.conversationKey, assistantId: assistant._id }) : null;
  if (!conversation) {
    conversation = {
      _id: new ObjectId(),
      assistantId: assistant._id,
      key: newConversationKey(),
      messages: [],
      userMessages: 0,
      lead: null,
      leadNotificationStatus: "none",
      mode: "basic",
      basicStep: "none",
      draftName: null,
      pageUrl: input.pageUrl,
      origin: input.origin,
      ipHash,
      createdAt: now,
      updatedAt: now,
    };
    await collection.insertOne(conversation);
  }

  const userTurn = { role: "user" as const, text: message.slice(0, 4000), at: now };
  const history = [...conversation.messages, userTurn];
  await collection.updateOne(
    { _id: conversation._id },
    { $push: { messages: { $each: [userTurn], $slice: -MAX_STORED_MESSAGES } }, $inc: { userMessages: 1 }, $set: { updatedAt: now } },
  );
  const userMessages = conversation.userMessages + 1;

  let lead = conversation.lead;
  let leadChanged = false;
  let reply: string;
  let mode: ChatMode = "basic";
  let basicStep = conversation.basicStep;
  let draftName = conversation.draftName;

  if (userMessages > ASSISTANT_LIMITS.userMessagesPerConversation) {
    reply = lead ? "Thanks! The team has your details and will be in touch soon." : "This chat has got quite long, so it's best to continue with the team directly. Please leave your name and phone number or email, and they'll get back to you.";
  } else {
    // AI only while within the assistant's daily budget; the scripted flow is free and always available.
    let useAi = isAiConfigured();
    if (useAi) {
      const daily = await consumeRateLimit(dailyUsageKey(assistant._id, now), assistant.dailyMessageLimit, 24 * 60 * 60);
      useAi = daily.allowed;
    }

    let aiFailed = false;
    if (useAi) {
      try {
        const result = await generateAssistantReply({
          assistant,
          history,
          lead,
          saveLead: async (toolInput) => {
            const merged = mergeLead(lead, toolInput);
            if ("error" in merged) return merged.error;
            lead = merged.lead;
            leadChanged = true;
            return "Saved. Let the visitor know the team will get in touch, and ask if there's anything else they'd like to add.";
          },
        });
        reply = result.text;
        mode = "ai";
        basicStep = lead ? "done" : "none";
      } catch (error) {
        aiFailed = true;
        logServerError(`[chat] AI reply failed for assistant ${assistant.publicId}; using the scripted flow`, error instanceof AiUnavailableError ? (error.cause ?? error) : error);
        reply = "";
      }
    } else {
      reply = "";
    }

    if (mode === "basic") {
      const outcome = basicReply({ basicStep, draftName, lead }, message, assistant.name, aiFailed);
      reply = outcome.reply;
      basicStep = outcome.step;
      if (outcome.draftName !== undefined) draftName = outcome.draftName;
      if (outcome.lead) {
        lead = outcome.lead;
        leadChanged = true;
      }
    }
  }

  const assistantTurn = { role: "assistant" as const, text: reply.slice(0, 4000), at: new Date() };
  const firstCapture = leadChanged && !conversation.lead;
  await collection.updateOne(
    { _id: conversation._id },
    {
      $push: { messages: { $each: [assistantTurn], $slice: -MAX_STORED_MESSAGES } },
      $set: {
        mode,
        basicStep,
        draftName,
        updatedAt: assistantTurn.at,
        ...(leadChanged && { lead }),
        ...(firstCapture && { leadNotificationStatus: "pending" as const }),
      },
    },
  );

  return {
    ok: true,
    conversationKey: conversation.key,
    conversationId: conversation._id.toHexString(),
    reply: assistantTurn.text,
    mode,
    leadCaptured: Boolean(lead),
    notifyLead: firstCapture,
  };
}
