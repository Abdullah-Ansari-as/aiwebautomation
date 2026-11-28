import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { MongoClient } from "mongodb";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dropTestDatabase, setupTestDatabase } from "./support/test-env";

/**
 * AI chat assistants: admin CRUD, the chat engine (scripted and AI modes),
 * the public widget endpoints and lead emails. AI mode runs the real
 * Anthropic SDK against a local fake of the Messages API, so the request
 * shape (model, tools, fallbacks) and the tool loop are exercised for real.
 */

const ctx = vi.hoisted(() => ({
  role: "superadmin" as "superadmin" | "admin" | "viewer" | null,
  afterTasks: [] as Promise<unknown>[],
}));

vi.mock("@/lib/auth/session", () => ({
  requireAdmin: async (minimum: "superadmin" | "admin" | "viewer" = "viewer") => {
    const rank = { viewer: 1, admin: 2, superadmin: 3 };
    if (!ctx.role) throw Object.assign(new Error("NEXT_REDIRECT /admin/login"), { url: "/admin/login" });
    if (rank[ctx.role] < rank[minimum]) throw Object.assign(new Error("NEXT_REDIRECT forbidden"), { url: "/admin?notice=forbidden" });
    return { userId: "superadmin", role: ctx.role, email: "owner@example.com", name: "Test Owner" };
  },
  actorLabel: (s: { name: string; email: string }) => `${s.name} (${s.email})`,
}));
vi.mock("next/server", () => ({
  after: (task: () => Promise<unknown>) => {
    ctx.afterTasks.push(Promise.resolve().then(task));
  },
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

/* ---------------- Fake Anthropic Messages API ---------------- */

const fake = { mode: "normal" as "normal" | "error", requests: [] as { url: string; headers: IncomingHttpHeaders; body: Record<string, unknown> }[] };
type ApiMessage = { role: string; content: string | { type: string; text?: string; content?: unknown }[] };

function fakeReply(body: { model: string; messages: ApiMessage[] }) {
  const last = body.messages[body.messages.length - 1];
  const message = (content: unknown[], stop: string) => ({
    id: `msg_${fake.requests.length}`,
    type: "message",
    role: "assistant",
    model: body.model,
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 100, output_tokens: 20 },
  });
  if (Array.isArray(last.content) && last.content.some((b) => b.type === "tool_result")) {
    const result = last.content.find((b) => b.type === "tool_result");
    const saved = JSON.stringify(result?.content ?? "").includes("Saved");
    return message([{ type: "text", text: saved ? "Thanks Mike! Our team will call you shortly." : "Could you check that number for me?" }], "end_turn");
  }
  const text = typeof last.content === "string" ? last.content : last.content.map((b) => b.text ?? "").join(" ");
  const phone = text.match(/\+?\d[\d ()-]{6,}\d|\bPHONE:\S+/)?.[0];
  if (phone) {
    return message(
      [
        { type: "thinking", thinking: "", signature: "sig" },
        { type: "tool_use", id: "toolu_1", name: "save_lead", input: { name: "Mike Johnson", phone: phone.replace("PHONE:", ""), email: "", need: "Leaking pipe under the kitchen sink in Dallas" } },
      ],
      "tool_use",
    );
  }
  return message([{ type: "text", text: "We fix leaks, install water heaters and unclog drains. Would you like a free quote?" }], "end_turn");
}

let server: Server;
async function startFakeAnthropic(): Promise<string> {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const body = JSON.parse(raw || "{}");
      fake.requests.push({ url: req.url ?? "", headers: req.headers, body });
      if (fake.mode === "error") {
        res.writeHead(500, { "content-type": "application/json", "x-should-retry": "false" });
        res.end(JSON.stringify({ type: "error", error: { type: "api_error", message: "Internal server error" } }));
        return;
      }
      res.writeHead(200, { "content-type": "application/json", "request-id": "req_test" });
      res.end(JSON.stringify(fakeReply(body)));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/* ---------------- App setup ---------------- */

const { uri, dbName } = setupTestDatabase();
process.env.APP_URL = "http://localhost:3000";

const { setupDatabase } = await import("../db/schema.mjs");
const actions = await import("@/lib/actions/assistants");
const assistants = await import("@/lib/server/assistants");
const chat = await import("@/lib/server/chat");
const { notifyChatLead } = await import("@/lib/server/chat-notifications");
const configRoute = await import("@/app/api/widget/config/route");
const chatRoute = await import("@/app/api/widget/chat/route");
const { closeMongo } = await import("@/lib/server/mongodb");
const { rateLimitTestHooks } = await import("@/lib/server/rate-limit");

let raw: MongoClient;
const col = (name: string) => raw.db(dbName).collection(name);

beforeAll(async () => {
  raw = await new MongoClient(uri).connect();
  await setupDatabase(raw.db(dbName));
  process.env.ANTHROPIC_BASE_URL = await startFakeAnthropic();
});
afterAll(async () => {
  server.close();
  await closeMongo();
  await raw.close();
  await dropTestDatabase(uri, dbName);
  delete process.env.ANTHROPIC_BASE_URL;
  delete process.env.ANTHROPIC_API_KEY;
});
let ipCounter = 1;
const nextIp = () => `198.51.100.${ipCounter++}`;
beforeEach(() => {
  ctx.role = "superadmin";
  fake.mode = "normal";
  fake.requests = [];
  delete process.env.ANTHROPIC_API_KEY;
});
afterEach(async () => {
  await Promise.allSettled(ctx.afterTasks.splice(0));
  vi.unstubAllGlobals();
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
  delete process.env.LEADS_NOTIFY_EMAIL;
});

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};

const KNOWLEDGE = "Services: leak repair, water heaters, drain cleaning.\nService area: Dallas, Texas.\nHours: Mon–Sat 7am–7pm.";

async function createTestAssistant(overrides: Record<string, string> = {}) {
  const result = await actions.saveAssistantAction(
    null,
    {},
    form({ name: "Mike's Plumbing", knowledge: KNOWLEDGE, greeting: "Hi! Need a plumber?", quickReplies: "Prices?\nAreas you cover?", notifyEmail: "mike@mikesplumbing.com", dailyMessageLimit: "300", ...overrides }),
  );
  expect(result.ok, result.error).toBe(true);
  const id = result.redirectTo!.split("/").pop()!;
  const doc = (await col("assistants").findOne({ _id: new (await import("mongodb")).ObjectId(id) }))!;
  return { id, publicId: doc.publicId as string, doc };
}

async function loadAssistant(publicId: string) {
  return (await assistants.findPublicAssistant(publicId))!;
}

/* ================================================================== */

describe("admin: assistants", () => {
  it("validates the form and normalises allowed websites", async () => {
    const bad = await actions.saveAssistantAction(null, {}, form({ name: "M", notifyEmail: "nope", allowedOrigins: "not a website", accentColor: "red", dailyMessageLimit: "5" }));
    expect(bad.ok).toBeUndefined();
    expect(Object.keys(bad.fieldErrors ?? {}).sort()).toEqual(["accentColor", "allowedOrigins", "dailyMessageLimit", "name", "notifyEmail"]);

    const { doc } = await createTestAssistant({ allowedOrigins: "www.mikesplumbing.com/contact\nhttps://mikesplumbing.com, http://localhost:4100" });
    expect(doc.publicId).toMatch(/^ast_[a-z0-9]{16}$/);
    expect(doc.allowedOrigins).toEqual(["https://www.mikesplumbing.com", "https://mikesplumbing.com", "http://localhost:4100"]);
    expect(doc.quickReplies).toEqual(["Prices?", "Areas you cover?"]);
    expect(doc.status).toBe("active");
  });

  it("only admins can create, and deleting removes the chat history", async () => {
    ctx.role = "viewer";
    await expect(actions.saveAssistantAction(null, {}, form({ name: "Viewer Co" }))).rejects.toThrow(/forbidden/);
    ctx.role = "superadmin";

    const { id, publicId } = await createTestAssistant();
    const reply = await chat.handleChatMessage({ assistant: await loadAssistant(publicId), conversationKey: null, message: "hello", pageUrl: null, origin: null, ip: nextIp() });
    expect(reply.ok).toBe(true);
    expect(await col("chat_conversations").countDocuments({ assistantId: new (await import("mongodb")).ObjectId(id) })).toBe(1);

    expect((await actions.deleteAssistantAction(id)).ok).toBe(true);
    expect(await col("assistants").countDocuments({ publicId })).toBe(0);
    expect(await col("chat_conversations").countDocuments({ assistantId: new (await import("mongodb")).ObjectId(id) })).toBe(0);
    expect(await assistants.findPublicAssistant(publicId)).toBeNull();
  });
});

describe("chat: helpers", () => {
  it("finds contact details and names in free text", () => {
    expect(chat.extractContact("call me on +1 (555) 123-4567 please")).toEqual({ email: null, phone: "+1 (555) 123-4567" });
    expect(chat.extractContact("mike@example.com or 0412 345 678")).toEqual({ email: "mike@example.com", phone: "0412 345 678" });
    expect(chat.extractContact("tomorrow at 5")).toEqual({ email: null, phone: null });
    expect(chat.extractName("Hi, I'm Mike Johnson!")).toBe("Mike Johnson");
    expect(chat.extractName("my name is Sarah")).toBe("Sarah");
  });

  it("validates and merges save_lead input", () => {
    expect(chat.mergeLead(null, { name: "Mike", phone: "", email: "", need: "x" })).toEqual({ error: expect.stringContaining("phone number or email") });
    expect(chat.mergeLead(null, { name: "Mike", phone: "abc", email: "", need: "x" })).toEqual({ error: expect.stringContaining("phone number doesn't look valid") });
    const first = chat.mergeLead(null, { name: "Mike", phone: "+1 555 123 4567", email: "", need: "Leak" });
    expect("lead" in first && first.lead).toMatchObject({ name: "Mike", phone: "+1 555 123 4567", email: null, need: "Leak" });
    const merged = chat.mergeLead("lead" in first ? first.lead : null, { name: "", phone: "", email: "MIKE@Example.com", need: "" });
    expect("lead" in merged && merged.lead).toMatchObject({ name: "Mike", phone: "+1 555 123 4567", email: "mike@example.com", need: "Leak" });
  });
});

describe("chat: basic mode (no AI key)", () => {
  it("collects name and contact details, then saves the lead once", async () => {
    const { publicId } = await createTestAssistant();
    const assistant = await loadAssistant(publicId);
    const ip = nextIp();
    const send = async (message: string, key: string | null) => {
      const r = await chat.handleChatMessage({ assistant, conversationKey: key, message, pageUrl: "https://mikesplumbing.com/contact", origin: "https://mikesplumbing.com", ip });
      if (!r.ok) throw new Error(r.error);
      return r;
    };

    const r1 = await send("Do you fix leaking pipes on Saturdays?", null);
    expect(r1.mode).toBe("basic");
    expect(r1.reply).toMatch(/What's your name\?/);
    expect(r1.conversationKey).toMatch(/^[A-Za-z0-9_-]{32}$/);

    const r2 = await send("I'm Mike", r1.conversationKey);
    expect(r2.conversationKey).toBe(r1.conversationKey);
    expect(r2.reply).toContain("Nice to meet you, Mike!");

    const r3 = await send("tomorrow is fine", r1.conversationKey);
    expect(r3.reply).toMatch(/couldn't find a phone number or email/);
    expect(r3.leadCaptured).toBe(false);

    const r4 = await send("+1 555 123 4567", r1.conversationKey);
    expect(r4.leadCaptured).toBe(true);
    expect(r4.notifyLead).toBe(true);
    expect(r4.reply).toContain("Mike's Plumbing team will get back to you");

    const r5 = await send("The leak is under the kitchen sink", r1.conversationKey);
    expect(r5.notifyLead).toBe(false);

    const doc = (await col("chat_conversations").findOne({ key: r1.conversationKey }))!;
    expect(doc.lead).toMatchObject({ name: "Mike", phone: "+1 555 123 4567", email: null });
    expect(doc.lead.need).toContain("kitchen sink");
    expect(doc.userMessages).toBe(5);
    expect(doc.messages).toHaveLength(10);
    expect(doc.leadNotificationStatus).toBe("pending");
    expect(doc.pageUrl).toBe("https://mikesplumbing.com/contact");
  });

  it("rejects empty or oversized messages and limits fast senders", async () => {
    const { publicId } = await createTestAssistant();
    const assistant = await loadAssistant(publicId);
    const base = { assistant, conversationKey: null, pageUrl: null, origin: null };
    expect(await chat.handleChatMessage({ ...base, message: "   ", ip: nextIp() })).toMatchObject({ ok: false, status: 400 });
    expect(await chat.handleChatMessage({ ...base, message: "x".repeat(1001), ip: nextIp() })).toMatchObject({ ok: false, status: 400 });

    const ip = nextIp();
    for (let i = 0; i < 30; i++) expect((await chat.handleChatMessage({ ...base, message: `hi ${i}`, ip })).ok).toBe(true);
    expect(await chat.handleChatMessage({ ...base, message: "one more", ip })).toMatchObject({ ok: false, status: 429 });
  });

  it("an unknown or another assistant's conversation key starts a new conversation", async () => {
    const a = await createTestAssistant();
    const b = await createTestAssistant({ name: "Other Business" });
    const first = await chat.handleChatMessage({ assistant: await loadAssistant(a.publicId), conversationKey: null, message: "hello", pageUrl: null, origin: null, ip: nextIp() });
    if (!first.ok) throw new Error("expected ok");
    const other = await chat.handleChatMessage({ assistant: await loadAssistant(b.publicId), conversationKey: first.conversationKey, message: "hello", pageUrl: null, origin: null, ip: nextIp() });
    if (!other.ok) throw new Error("expected ok");
    expect(other.conversationKey).not.toBe(first.conversationKey);
  });
});

describe("chat: AI mode (fake Anthropic API)", () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-test-not-real";
  });

  it("answers from the business information with the expected request", async () => {
    const { publicId } = await createTestAssistant({ instructions: "Always offer a free estimate." });
    const r = await chat.handleChatMessage({ assistant: await loadAssistant(publicId), conversationKey: null, message: "What do you do?", pageUrl: null, origin: null, ip: nextIp() });
    if (!r.ok) throw new Error(r.error);
    expect(r.mode).toBe("ai");
    expect(r.reply).toContain("We fix leaks");

    expect(fake.requests).toHaveLength(1);
    const { url, headers, body } = fake.requests[0];
    expect(url).toContain("/v1/messages");
    // SDK 1.x sends the API key as a bearer token.
    expect(headers.authorization).toBe("Bearer sk-ant-test-not-real");
    expect(headers["anthropic-beta"]).toContain("server-side-fallback-2026-07-01");
    expect(body).toMatchObject({ model: "claude-opus-5-5", fallbacks: "default", output_config: { effort: "low" } });
    expect(body.thinking).toBeUndefined();
    const system = body.system as { text: string; cache_control?: unknown }[];
    expect(system[0].text).toContain("Mike's Plumbing");
    expect(system[0].text).toContain("<business_information>\nServices: leak repair");
    expect(system[0].text).toContain("Always offer a free estimate.");
    expect(system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(system[1].text).toContain("No contact details have been saved");
    const tools = body.tools as { name: string; strict: boolean; input_schema: { required: string[] } }[];
    expect(tools[0]).toMatchObject({ name: "save_lead", strict: true });
    expect(tools[0].input_schema.required).toEqual(["name", "phone", "email", "need"]);
    expect(body.messages).toEqual([{ role: "user", content: "What do you do?" }]);
  });

  it("saves the lead through the save_lead tool and confirms in the same reply", async () => {
    const { publicId } = await createTestAssistant();
    const assistant = await loadAssistant(publicId);
    const ip = nextIp();
    const r1 = await chat.handleChatMessage({ assistant, conversationKey: null, message: "My kitchen sink is leaking", pageUrl: null, origin: null, ip });
    if (!r1.ok) throw new Error(r1.error);
    const r2 = await chat.handleChatMessage({ assistant, conversationKey: r1.conversationKey, message: "I'm Mike Johnson, call me on +1 555 123 4567", pageUrl: null, origin: null, ip });
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.reply).toBe("Thanks Mike! Our team will call you shortly.");
    expect(r2.leadCaptured).toBe(true);
    expect(r2.notifyLead).toBe(true);

    // Second turn = 2 API calls: the tool call, then the reply after the tool result.
    expect(fake.requests).toHaveLength(3);
    const history = fake.requests[1].body.messages as ApiMessage[];
    expect(history.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    const toolTurn = fake.requests[2].body.messages as ApiMessage[];
    expect(JSON.stringify(toolTurn[toolTurn.length - 1])).toContain("tool_result");

    const doc = (await col("chat_conversations").findOne({ key: r1.conversationKey }))!;
    expect(doc.lead).toMatchObject({ name: "Mike Johnson", phone: "+1 555 123 4567", need: "Leaking pipe under the kitchen sink in Dallas" });
    expect(doc.mode).toBe("ai");

    // The next request tells Claude the details are already saved.
    await chat.handleChatMessage({ assistant, conversationKey: r1.conversationKey, message: "Thanks!", pageUrl: null, origin: null, ip });
    const last = fake.requests[fake.requests.length - 1].body.system as { text: string }[];
    expect(last[1].text).toContain("already saved for this visitor (name: Mike Johnson, phone: +1 555 123 4567)");
  });

  it("an invalid phone from the model is not saved and the model is told why", async () => {
    const { publicId } = await createTestAssistant();
    const r = await chat.handleChatMessage({ assistant: await loadAssistant(publicId), conversationKey: null, message: "PHONE:12", pageUrl: null, origin: null, ip: nextIp() });
    if (!r.ok) throw new Error(r.error);
    expect(r.leadCaptured).toBe(false);
    expect(r.reply).toBe("Could you check that number for me?");
    expect(JSON.stringify(fake.requests[1].body.messages)).toContain("phone number doesn't look valid");
  });

  it("falls back to the scripted flow when the AI API fails", async () => {
    fake.mode = "error";
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { publicId } = await createTestAssistant();
    const r = await chat.handleChatMessage({ assistant: await loadAssistant(publicId), conversationKey: null, message: "Do you do emergency callouts?", pageUrl: null, origin: null, ip: nextIp() });
    if (!r.ok) throw new Error(r.error);
    expect(r.mode).toBe("basic");
    expect(r.reply).toMatch(/^Sorry, I can't look that up right now.*What's your name\?$/);
    expect(errors.mock.calls.flat().join(" ")).not.toContain("sk-ant-test-not-real");
    errors.mockRestore();
  });

  it("stops using AI after the daily message limit (scripted flow continues)", async () => {
    const { publicId } = await createTestAssistant({ dailyMessageLimit: "10" });
    const assistant = await loadAssistant(publicId);
    for (let i = 0; i < 10; i++) {
      const r = await chat.handleChatMessage({ assistant, conversationKey: null, message: `question ${i}`, pageUrl: null, origin: null, ip: nextIp() });
      expect(r.ok && r.mode).toBe("ai");
    }
    const callsBefore = fake.requests.length;
    const over = await chat.handleChatMessage({ assistant, conversationKey: null, message: "question 11", pageUrl: null, origin: null, ip: nextIp() });
    expect(over.ok && over.mode).toBe("basic");
    expect(fake.requests.length).toBe(callsBefore);
  });
});

describe("widget endpoints", () => {
  const get = (id: string, origin?: string) => configRoute.GET(new Request(`http://localhost:3000/api/widget/config?id=${id}`, { headers: origin ? { origin } : {} }));
  const post = (body: unknown, origin?: string) =>
    chatRoute.POST(
      new Request("http://localhost:3000/api/widget/chat", {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": nextIp(), ...(origin && { origin }) },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    );

  it("serves only public settings, with CORS for allowed websites", async () => {
    const { publicId } = await createTestAssistant({ allowedOrigins: "mikesplumbing.com" });
    const ok = await get(publicId, "https://www.mikesplumbing.com");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("access-control-allow-origin")).toBe("https://www.mikesplumbing.com");
    const config = await ok.json();
    expect(config).toMatchObject({ id: publicId, name: "Mike's Plumbing", greeting: "Hi! Need a plumber?", quickReplies: ["Prices?", "Areas you cover?"], ai: false });
    expect(JSON.stringify(config)).not.toContain("leak repair");
    expect(JSON.stringify(config)).not.toContain("mike@mikesplumbing.com");

    expect((await get(publicId, "https://evil.example.org")).status).toBe(403);
    expect((await get(publicId, "http://localhost:3000")).status).toBe(200); // the app itself (admin test chat)
    expect((await get(publicId)).status).toBe(200); // same-origin GET: browsers send no Origin header
    const fromReferer = (referer: string) => configRoute.GET(new Request(`http://localhost:3000/api/widget/config?id=${publicId}`, { headers: { referer } }));
    expect((await fromReferer("http://localhost:3000/admin/assistants/x")).status).toBe(200);
    expect((await fromReferer("https://evil.example.org/page")).status).toBe(403);
    expect((await get(publicId, "null")).status).toBe(403); // sandboxed / privacy-stripped origin
    expect((await get("ast_aaaaaaaaaaaaaaaa", "https://mikesplumbing.com")).status).toBe(404);
    expect((await get("../../etc", "https://mikesplumbing.com")).status).toBe(404);
  });

  it("hides paused assistants and resolves the website assistant", async () => {
    const { id, publicId } = await createTestAssistant();
    expect((await get("site")).status).toBe(404);
    expect((await actions.setSiteAssistantAction(publicId)).ok).toBe(true);
    const site = await get("site", "http://localhost:3000");
    expect(site.status).toBe(200);
    expect((await site.json()).id).toBe(publicId);

    await actions.saveAssistantAction(id, {}, form({ name: "Mike's Plumbing", knowledge: KNOWLEDGE, status: "paused", dailyMessageLimit: "300" }));
    expect((await get(publicId)).status).toBe(404);
    expect((await get("site")).status).toBe(404);
  });

  it("chat endpoint: replies, validates input and enforces the website lock", async () => {
    const { publicId } = await createTestAssistant({ allowedOrigins: "mikesplumbing.com" });
    const res = await post({ assistant: publicId, message: "Hello there", page: "https://mikesplumbing.com/services?email=secret@example.com" }, "https://mikesplumbing.com");
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("https://mikesplumbing.com");
    const data = await res.json();
    expect(data.reply).toMatch(/What's your name\?/);
    expect(data.conversation).toMatch(/^[A-Za-z0-9_-]{32}$/);
    const doc = (await col("chat_conversations").findOne({ key: data.conversation }))!;
    expect(doc.pageUrl).toBe("https://mikesplumbing.com/services"); // query string (personal data) dropped

    expect((await post({ assistant: publicId, message: "hi" }, "https://copycat.example.net")).status).toBe(403);
    expect((await post("{not json", "https://mikesplumbing.com")).status).toBe(400);
    expect((await post({ assistant: "nope", message: "hi" }, "https://mikesplumbing.com")).status).toBe(404);

    const preflight = chatRoute.OPTIONS(new Request("http://localhost:3000/api/widget/chat", { method: "OPTIONS", headers: { origin: "https://mikesplumbing.com" } }));
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-methods")).toContain("POST");
    expect(preflight.headers.get("access-control-allow-headers")).toBe("Content-Type");
  });
});

describe("chat lead emails", () => {
  it("emails the client once with the details and the conversation", async () => {
    process.env.RESEND_API_KEY = "re_test_not_a_real_key_123456";
    process.env.EMAIL_FROM = "WebAIAutomation <leads@example.com>";
    process.env.LEADS_NOTIFY_EMAIL = "owner@example.com";
    const resend = vi.fn(async () => new Response('{"id":"email_1"}', { status: 200 }));
    vi.stubGlobal("fetch", resend);
    rateLimitTestHooks.reset();

    const { publicId } = await createTestAssistant();
    const assistant = await loadAssistant(publicId);
    const ip = nextIp();
    const r1 = await chat.handleChatMessage({ assistant, conversationKey: null, message: "Need a water heater installed", pageUrl: null, origin: null, ip });
    if (!r1.ok) throw new Error("expected ok");
    await chat.handleChatMessage({ assistant, conversationKey: r1.conversationKey, message: "Sarah", pageUrl: null, origin: null, ip });
    const r3 = await chat.handleChatMessage({ assistant, conversationKey: r1.conversationKey, message: "sarah@example.com", pageUrl: null, origin: null, ip });
    if (!r3.ok) throw new Error("expected ok");
    expect(r3.notifyLead).toBe(true);

    await notifyChatLead(r3.conversationId);
    await notifyChatLead(r3.conversationId); // a retry must not send twice
    expect(resend).toHaveBeenCalledTimes(1);
    const body = JSON.parse((resend.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.to).toEqual(["mike@mikesplumbing.com"]);
    expect(body.reply_to).toBe("sarah@example.com");
    expect(body.subject).toBe("New website lead: Sarah");
    expect(body.text).toContain("Visitor: Need a water heater installed");
    expect(body.text).toContain("Email: sarah@example.com");
    const doc = (await col("chat_conversations").findOne({ key: r1.conversationKey }))!;
    expect(doc.leadNotificationStatus).toBe("sent");
  });

  it("caps lead emails per visitor, so the chat can't be used to flood an inbox", async () => {
    process.env.RESEND_API_KEY = "re_test_not_a_real_key_123456";
    process.env.EMAIL_FROM = "WebAIAutomation <leads@example.com>";
    const resend = vi.fn(async () => new Response('{"id":"email_1"}', { status: 200 }));
    vi.stubGlobal("fetch", resend);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { publicId } = await createTestAssistant();
    const assistant = await loadAssistant(publicId);
    const ip = nextIp();
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      const r1 = await chat.handleChatMessage({ assistant, conversationKey: null, message: "hello", pageUrl: null, origin: null, ip });
      if (!r1.ok) throw new Error("expected ok");
      await chat.handleChatMessage({ assistant, conversationKey: r1.conversationKey, message: `Spammer ${i}`, pageUrl: null, origin: null, ip });
      const r3 = await chat.handleChatMessage({ assistant, conversationKey: r1.conversationKey, message: `spam${i}@example.com`, pageUrl: null, origin: null, ip });
      if (!r3.ok) throw new Error("expected ok");
      ids.push(r3.conversationId);
    }
    for (const id of ids) await notifyChatLead(id);
    expect(resend).toHaveBeenCalledTimes(3);
    const statuses = await col("chat_conversations").find({ assistantId: assistant._id }).map((d) => d.leadNotificationStatus).toArray();
    expect(statuses.sort()).toEqual(["failed", "sent", "sent", "sent"]);
    expect(await col("chat_conversations").countDocuments({ assistantId: assistant._id, lead: { $type: "object" } })).toBe(4); // all leads still saved
    warn.mockRestore();
  });
});
