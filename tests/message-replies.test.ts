import { randomUUID } from "node:crypto";
import { MongoClient, ObjectId } from "mongodb";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dropTestDatabase, setupTestDatabase } from "./support/test-env";

/**
 * Replying to contact-form messages from the admin: the email always goes out
 * from the site address (hannah@…) whoever sends it, the reply is stored with
 * the message, double submits send once, and viewers can't send.
 */

const ctx = vi.hoisted(() => ({
  role: "superadmin" as "superadmin" | "admin" | "viewer" | null,
  userId: "superadmin",
}));

vi.mock("@/lib/auth/session", () => ({
  requireAdmin: async (minimum: "superadmin" | "admin" | "viewer" = "viewer") => {
    const rank = { viewer: 1, admin: 2, superadmin: 3 };
    if (!ctx.role) throw Object.assign(new Error("NEXT_REDIRECT /admin/login"), { url: "/admin/login" });
    if (rank[ctx.role] < rank[minimum]) throw Object.assign(new Error("NEXT_REDIRECT forbidden"), { url: "/admin?notice=forbidden" });
    return { userId: ctx.userId, role: ctx.role, email: `${ctx.userId}@team.example`, name: "Team Member" };
  },
  actorLabel: (s: { name: string; email: string }) => `${s.name} (${s.email})`,
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

const { uri, dbName } = setupTestDatabase();

const { setupDatabase } = await import("../db/schema.mjs");
const inbox = await import("@/lib/actions/inbox");
const replies = await import("@/lib/server/message-replies");
const { createMessage } = await import("@/lib/server/messages");
const { closeMongo } = await import("@/lib/server/mongodb");
const { rateLimitTestHooks } = await import("@/lib/server/rate-limit");

let raw: MongoClient;
const col = (name: string) => raw.db(dbName).collection(name);

beforeAll(async () => {
  raw = await new MongoClient(uri).connect();
  await setupDatabase(raw.db(dbName));
});
afterAll(async () => {
  await closeMongo();
  await raw.close();
  await dropTestDatabase(uri, dbName);
});
beforeEach(() => {
  ctx.role = "superadmin";
  ctx.userId = "superadmin";
  rateLimitTestHooks.reset();
  process.env.RESEND_API_KEY = "re_test_not_a_real_key_123456";
  process.env.EMAIL_FROM = "Hannah at WebAIAutomation <hannah@webaiautomation.com>";
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
});

const newMessage = async (name = "Khizra Razzaqi") =>
  (
    await createMessage({
      name,
      email: "pitch@vendor.example",
      topic: "other",
      message: "Hello, I'd like to pitch a guest article.\n\nOutline: four practical steps for small stores.",
      sourcePath: "/contact",
      ipHash: null,
      userAgent: null,
    })
  ).id.toHexString();

const replyForm = (body: string, requestKey: string = randomUUID()) => {
  const fd = new FormData();
  fd.set("body", body);
  fd.set("requestKey", requestKey);
  return fd;
};

const stubResend = () => {
  const resend = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response('{"id":"email_1"}', { status: 200 }));
  vi.stubGlobal("fetch", resend);
  return resend;
};
const sentPayload = (resend: ReturnType<typeof stubResend>, call = 0) => JSON.parse(String(resend.mock.calls[call][1].body));

describe("message replies", () => {
  it("sends from hannah@, quotes the original, stores the reply and marks the message replied", async () => {
    const resend = stubResend();
    const id = await newMessage();
    const result = await inbox.sendMessageReplyAction(id, {}, replyForm("Hi Khizra,\n\nThanks! Please send the draft.\n\nBest regards,\nThe team"));
    expect(result).toEqual({ ok: true, message: "Reply sent to pitch@vendor.example from hannah@webaiautomation.com." });

    expect(resend).toHaveBeenCalledTimes(1);
    const [url, init] = resend.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toMatch(/^message-reply-[0-9a-f-]{36}$/);
    const payload = sentPayload(resend);
    expect(payload.from).toBe("Hannah at WebAIAutomation <hannah@webaiautomation.com>");
    expect(payload.reply_to).toBe("hannah@webaiautomation.com");
    expect(payload.to).toEqual(["pitch@vendor.example"]);
    expect(payload.subject).toMatch(/^Re: your message \(MSG-[A-Z2-9]{6}\)$/);
    expect(payload.text).toContain("Thanks! Please send the draft.");
    expect(payload.text).toContain("Khizra Razzaqi wrote:\n> Hello, I'd like to pitch a guest article.");

    const stored = await col("message_replies").find({ messageId: new ObjectId(id) }).toArray();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ to: "pitch@vendor.example", from: payload.from, sentBy: "Team Member (superadmin@team.example)" });
    expect((await col("messages").findOne({ _id: new ObjectId(id) }))?.status).toBe("replied");
    expect(await replies.listMessageReplies(id)).toHaveLength(1);
    expect(await col("activity").countDocuments({ action: "message.replied" })).toBeGreaterThan(0);
  });

  it("always uses hannah@ even when EMAIL_FROM is a test or other sender", async () => {
    process.env.EMAIL_FROM = "WebAIAutomation <onboarding@resend.dev>";
    const resend = stubResend();
    ctx.role = "admin";
    ctx.userId = "teammate1";
    expect((await inbox.sendMessageReplyAction(await newMessage(), {}, replyForm("Hello there"))).ok).toBe(true);
    expect(sentPayload(resend).from).toBe("Hannah at WebAIAutomation <hannah@webaiautomation.com>");
  });

  it("escapes HTML in the reply and the quoted message", async () => {
    const resend = stubResend();
    const id = await newMessage("Mallory <script>");
    await inbox.sendMessageReplyAction(id, {}, replyForm("<b>bold</b> & <img src=x onerror=alert(1)>"));
    const { html } = sentPayload(resend);
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;b&gt;bold&lt;/b&gt; &amp;");
  });

  it("a double submit of the same draft sends and stores one reply", async () => {
    const resend = stubResend();
    const id = await newMessage();
    const key = randomUUID();
    const [a, b] = await Promise.all([inbox.sendMessageReplyAction(id, {}, replyForm("Same reply", key)), inbox.sendMessageReplyAction(id, {}, replyForm("Same reply", key))]);
    expect(a.ok && b.ok).toBe(true);
    expect(await col("message_replies").countDocuments({ messageId: new ObjectId(id) })).toBe(1);
    // Both requests may reach Resend, but with the same idempotency key Resend sends once.
    const keys = new Set(resend.mock.calls.map(([, init]) => (init.headers as Record<string, string>)["Idempotency-Key"]));
    expect(keys.size).toBe(1);
    // A later retry with the same key doesn't call Resend again.
    resend.mockClear();
    expect((await inbox.sendMessageReplyAction(id, {}, replyForm("Same reply", key))).ok).toBe(true);
    expect(resend).not.toHaveBeenCalled();
  });

  it("nothing is stored when Resend fails, so the admin can retry", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"message":"boom"}', { status: 500 })));
    const id = await newMessage();
    const result = await inbox.sendMessageReplyAction(id, {}, replyForm("Hello"));
    expect(result.error).toMatch(/couldn't be sent/);
    expect(await col("message_replies").countDocuments({ messageId: new ObjectId(id) })).toBe(0);
    expect((await col("messages").findOne({ _id: new ObjectId(id) }))?.status).toBe("new");
  });

  it("validates input and email setup", async () => {
    const resend = stubResend();
    const id = await newMessage();
    expect((await inbox.sendMessageReplyAction(id, {}, replyForm("   "))).fieldErrors?.body).toBeTruthy();
    expect((await inbox.sendMessageReplyAction(id, {}, replyForm("x".repeat(5001)))).fieldErrors?.body).toBeTruthy();
    expect(await inbox.sendMessageReplyAction(id, {}, replyForm("Hello", "not-a-key"))).toEqual({ error: "Invalid request." });
    expect(await inbox.sendMessageReplyAction("nope", {}, replyForm("Hello"))).toEqual({ error: "Invalid request." });
    expect(await inbox.sendMessageReplyAction(new ObjectId().toHexString(), {}, replyForm("Hello"))).toEqual({ error: "This message no longer exists." });
    delete process.env.RESEND_API_KEY;
    expect((await inbox.sendMessageReplyAction(id, {}, replyForm("Hello"))).error).toMatch(/Email isn't set up/);
    expect(resend).not.toHaveBeenCalled();
  });

  it("viewers can't send, and each team member is rate-limited", async () => {
    const resend = stubResend();
    const id = await newMessage();
    ctx.role = "viewer";
    await expect(inbox.sendMessageReplyAction(id, {}, replyForm("Hello"))).rejects.toMatchObject({ url: "/admin?notice=forbidden" });
    expect(resend).not.toHaveBeenCalled();

    ctx.role = "admin";
    ctx.userId = "busy-admin";
    for (let i = 0; i < 30; i++) expect((await inbox.sendMessageReplyAction(id, {}, replyForm(`Reply ${i}`))).ok).toBe(true);
    expect((await inbox.sendMessageReplyAction(id, {}, replyForm("One more"))).error).toMatch(/Too many replies/);
  });

  it("deleting a message deletes its replies", async () => {
    stubResend();
    const id = await newMessage();
    await inbox.sendMessageReplyAction(id, {}, replyForm("Hello"));
    expect(await col("message_replies").countDocuments({ messageId: new ObjectId(id) })).toBe(1);
    expect((await inbox.deleteMessageAction(id)).ok).toBe(true);
    expect(await col("message_replies").countDocuments({ messageId: new ObjectId(id) })).toBe(0);
  });
});
