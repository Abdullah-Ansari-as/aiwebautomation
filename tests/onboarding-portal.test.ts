import { MongoClient, ObjectId } from "mongodb";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dropTestDatabase, setupTestDatabase } from "./support/test-env";

/**
 * Client onboarding form (/onboarding/<token>) and the read-only client
 * portal (/portal/<token>): admin links, the public form → paused assistant
 * draft + team email, and strict per-assistant data isolation in the portal.
 */

const ctx = vi.hoisted(() => ({
  role: "superadmin" as "superadmin" | "admin" | "viewer" | null,
  ip: "203.0.113.1",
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
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": ctx.ip, "user-agent": "Mozilla/5.0 vitest" }),
}));
vi.mock("next/server", () => ({
  after: (task: () => Promise<unknown>) => {
    ctx.afterTasks.push(Promise.resolve().then(task));
  },
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

const { uri, dbName } = setupTestDatabase();
process.env.APP_URL = "http://localhost:3000";

const { setupDatabase } = await import("../db/schema.mjs");
const onboardingActions = await import("@/lib/actions/onboarding");
const portalActions = await import("@/lib/actions/portal");
const assistantActions = await import("@/lib/actions/assistants");
const billing = await import("@/lib/actions/billing");
const onboarding = await import("@/lib/server/onboarding");
const portal = await import("@/lib/server/portal");
const assistants = await import("@/lib/server/assistants");
const chat = await import("@/lib/server/chat");
const exportRoute = await import("@/app/portal/[token]/export/route");
const { closeMongo } = await import("@/lib/server/mongodb");
const { rateLimitTestHooks } = await import("@/lib/server/rate-limit");

let raw: MongoClient;
const col = (name: string) => raw.db(dbName).collection(name);

beforeAll(async () => {
  raw = await new MongoClient(uri).connect();
  // Production validators, so every write below is checked against them.
  await setupDatabase(raw.db(dbName));
});
afterAll(async () => {
  await closeMongo();
  await raw.close();
  await dropTestDatabase(uri, dbName);
});
let ipCounter = 10;
beforeEach(() => {
  ctx.role = "superadmin";
  ctx.ip = `198.51.100.${ipCounter++}`;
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

const ANSWERS = {
  businessName: "Bright Plumbing",
  website: "brightplumbing.example",
  contactName: "Mike Bright",
  phone: "+1 555 010 2030",
  services: "Leak repair — from $120\nWater heater install — from $950",
  serviceArea: "Austin and Round Rock, Texas",
  hours: "Mon–Fri 8am–6pm",
  faqs: "Q: Free quotes?\nA: Yes.",
  leadEmail: "Leads@BrightPlumbing.example",
  brandColor: "#0EA5E9",
  notes: "No gas work.",
};
/** Looks human: rendered 10 seconds ago, honeypot empty. */
const onboardingForm = (overrides: Record<string, string> = {}) => form({ startedAt: String(Date.now() - 10_000), ...ANSWERS, ...overrides });

async function createClient(name = "Bright Plumbing LLC") {
  const result = await billing.saveClientAction(
    null,
    {},
    form({
      name,
      contactName: "Mike Bright",
      email: "mike@brightplumbing.example",
      phone: "",
      country: "United States",
      website: "brightplumbing.example",
      address: "",
      plan: "AI Lead Response",
      currency: "USD",
      monthlyFee: "299",
      setupFee: "0",
      billingDay: "1",
      status: "active",
      startDate: "2026-01-01",
      paymentLink: "",
      notes: "",
    }),
  );
  expect(result.ok, result.error).toBe(true);
  return result.redirectTo!.split("/").pop()!;
}

async function createLink(entries: Record<string, string>) {
  const result = await onboardingActions.createOnboardingLinkAction({}, form(entries));
  expect(result.ok, result.error).toBe(true);
  const id = result.redirectTo!.split("/").pop()!;
  const doc = (await col("onboarding_requests").findOne({ _id: new ObjectId(id) }))!;
  return { id, token: doc.token as string, doc };
}

/* ================================================================== */

describe("onboarding: form parsing and the assistant draft", () => {
  it("validates every field", () => {
    const bad = onboarding.parseOnboardingForm(form({ businessName: "B", website: "not a site", contactName: "", phone: "abc", services: "short", serviceArea: "", hours: "", leadEmail: "nope", brandColor: "red" }));
    expect(bad.answers).toBeUndefined();
    expect(Object.keys(bad.fieldErrors).sort()).toEqual(["brandColor", "businessName", "contactName", "hours", "leadEmail", "phone", "serviceArea", "services", "website"]);
    const tooLong = onboarding.parseOnboardingForm(form({ ...ANSWERS, faqs: "x".repeat(6001), notes: "y".repeat(2001) }));
    expect(Object.keys(tooLong.fieldErrors).sort()).toEqual(["faqs", "notes"]);
  });

  it("normalises answers and builds a paused assistant with the details as knowledge", () => {
    const { answers } = onboarding.parseOnboardingForm(form({ ...ANSWERS, phone: "", faqs: "", notes: "", brandColor: "" }));
    expect(answers).toMatchObject({ website: "https://brightplumbing.example/", leadEmail: "leads@brightplumbing.example", phone: null, brandColor: "#6d4aff" });
    const draft = onboarding.buildAssistantDraft(answers!, null);
    expect(draft).toMatchObject({ name: "Bright Plumbing", status: "paused", notifyEmail: "leads@brightplumbing.example", allowedOrigins: ["https://brightplumbing.example"], accentColor: "#6d4aff", clientId: null });
    expect(draft.greeting).toContain("Welcome to Bright Plumbing");
    expect(draft.knowledge).toContain("Services and prices:\nLeak repair — from $120");
    expect(draft.knowledge).toContain("Service area: Austin and Round Rock, Texas");
    expect(draft.knowledge).toContain("Opening hours: Mon–Fri 8am–6pm");
    expect(draft.knowledge).not.toContain("FAQs");
  });
});

describe("onboarding: admin links", () => {
  it("creates a link pre-filled from the client, or from a business name", async () => {
    const clientId = await createClient();
    const { token, doc } = await createLink({ clientId });
    expect(token).toMatch(/^[0-9a-f]{40}$/);
    expect(doc).toMatchObject({ status: "open", clientId: new ObjectId(clientId), prefill: { businessName: "Bright Plumbing LLC", website: "https://brightplumbing.example/", contactName: "Mike Bright", email: "mike@brightplumbing.example" }, notificationStatus: "none" });

    const loose = await createLink({ businessName: "Sunny Dental" });
    expect(loose.doc).toMatchObject({ clientId: null, prefill: { businessName: "Sunny Dental", website: "", email: "" } });

    expect(await onboardingActions.createOnboardingLinkAction({}, form({}))).toMatchObject({ fieldErrors: { businessName: expect.any(String) } });
    expect(await onboardingActions.createOnboardingLinkAction({}, form({ clientId: "bad" }))).toMatchObject({ fieldErrors: { clientId: expect.any(String) } });
    expect(await onboardingActions.createOnboardingLinkAction({}, form({ clientId: new ObjectId().toHexString() }))).toMatchObject({ error: "That client no longer exists." });

    // The one-click button on the client page.
    const oneClick = await onboardingActions.createClientOnboardingLinkAction(clientId);
    expect(oneClick.redirectTo).toMatch(/^\/admin\/onboarding\/[0-9a-f]{24}$/);
    expect((await onboarding.listOnboardingRequests({ clientId })).length).toBe(2);
  });

  it("viewers can read but not create or cancel", async () => {
    const { id } = await createLink({ businessName: "Viewer Test Co" });
    ctx.role = "viewer";
    await expect(onboardingActions.createOnboardingLinkAction({}, form({ businessName: "Nope Co" }))).rejects.toMatchObject({ url: "/admin?notice=forbidden" });
    await expect(onboardingActions.cancelOnboardingAction(id)).rejects.toMatchObject({ url: "/admin?notice=forbidden" });
    expect((await onboarding.getOnboardingRequest(id))?.status).toBe("open");
    ctx.role = null;
    await expect(onboarding.listOnboardingRequests()).rejects.toMatchObject({ url: "/admin/login" });
  });
});

describe("onboarding: the client's form", () => {
  it("submits once: creates a paused assistant for the client and emails the team", async () => {
    process.env.RESEND_API_KEY = "re_test_not_a_real_key_123456";
    process.env.EMAIL_FROM = "Hannah <hannah@example.com>";
    process.env.LEADS_NOTIFY_EMAIL = "owner@example.com";
    const resend = vi.fn(async () => new Response('{"id":"email_1"}', { status: 200 }));
    vi.stubGlobal("fetch", resend);

    const clientId = await createClient("Submit Test LLC");
    const { id, token } = await createLink({ clientId });
    expect(await onboarding.findPublicOnboarding(token)).toMatchObject({ status: "open", prefill: { businessName: "Submit Test LLC" } });

    const result = await onboardingActions.submitOnboardingAction(token, { status: "idle" }, onboardingForm());
    expect(result).toEqual({ status: "success" });
    await Promise.allSettled(ctx.afterTasks.splice(0));

    const doc = (await col("onboarding_requests").findOne({ _id: new ObjectId(id) }))!;
    expect(doc).toMatchObject({ status: "submitted", notificationStatus: "sent", answers: { businessName: "Bright Plumbing", leadEmail: "leads@brightplumbing.example", brandColor: "#0ea5e9" } });
    expect(doc.ipHash).toMatch(/^[0-9a-f]{32}$/);
    const assistant = (await col("assistants").findOne({ _id: doc.assistantId }))!;
    expect(assistant).toMatchObject({ status: "paused", clientId: new ObjectId(clientId), name: "Bright Plumbing", notifyEmail: "leads@brightplumbing.example", accentColor: "#0ea5e9", allowedOrigins: ["https://brightplumbing.example"] });
    expect(assistant.knowledge).toContain("FAQs:\nQ: Free quotes?");
    // Paused drafts are not served to the widget until the admin activates them.
    expect(await assistants.findPublicAssistant(assistant.publicId)).toBeNull();

    expect(resend).toHaveBeenCalledTimes(1);
    const body = JSON.parse((resend.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.to).toEqual(["owner@example.com"]);
    expect(body.subject).toBe("Onboarding form received: Bright Plumbing");
    expect(body.reply_to).toBe("leads@brightplumbing.example");
    expect(body.text).toContain("Client: Submit Test LLC");
    expect(body.text).toContain(`http://localhost:3000/admin/onboarding/${id}`);

    // The link now shows "received", and a second submit changes nothing.
    expect(await onboarding.findPublicOnboarding(token)).toEqual({ status: "submitted", businessName: "Bright Plumbing" });
    const again = await onboardingActions.submitOnboardingAction(token, { status: "idle" }, onboardingForm({ businessName: "Other Name" }));
    expect(again).toMatchObject({ status: "error", message: expect.stringContaining("already received") });
    expect(await col("assistants").countDocuments({ clientId: new ObjectId(clientId) })).toBe(1);

    // Admin view, and the quick "Activate" switch.
    const item = (await onboarding.getOnboardingRequest(id))!;
    expect(item).toMatchObject({ clientName: "Submit Test LLC", assistantName: "Bright Plumbing", assistantStatus: "paused" });
    expect(await onboarding.countOpenOnboarding()).toMatchObject({ submittedPaused: 1 });
    ctx.role = "viewer";
    await expect(assistantActions.setAssistantStatusAction(item.assistantId!, "active")).rejects.toMatchObject({ url: "/admin?notice=forbidden" });
    ctx.role = "superadmin";
    expect(await assistantActions.setAssistantStatusAction(item.assistantId!, "bogus")).toMatchObject({ error: "Invalid assistant." });
    expect((await assistantActions.setAssistantStatusAction(item.assistantId!, "active")).ok).toBe(true);
    expect(await assistants.findPublicAssistant(assistant.publicId)).not.toBeNull();
    expect(await onboarding.countOpenOnboarding()).toMatchObject({ submittedPaused: 0 });
  });

  it("without email configured the submission is still saved (marked not emailed)", async () => {
    const { id, token } = await createLink({ businessName: "No Email Co" });
    expect(await onboardingActions.submitOnboardingAction(token, { status: "idle" }, onboardingForm({ website: "", businessName: "No Email Co" }))).toEqual({ status: "success" });
    await Promise.allSettled(ctx.afterTasks.splice(0));
    const doc = (await col("onboarding_requests").findOne({ _id: new ObjectId(id) }))!;
    expect(doc).toMatchObject({ status: "submitted", notificationStatus: "not_configured" });
    expect((await col("assistants").findOne({ _id: doc.assistantId }))!).toMatchObject({ clientId: null, allowedOrigins: [] });
  });

  it("rejects bad input, bots, unknown and cancelled links", async () => {
    const { id, token } = await createLink({ businessName: "Guarded Co" });

    const invalid = await onboardingActions.submitOnboardingAction(token, { status: "idle" }, onboardingForm({ leadEmail: "nope", services: "" }));
    expect(invalid).toMatchObject({ status: "error", fieldErrors: { leadEmail: expect.any(String), services: expect.any(String) } });

    // Bots get a believable success, but nothing is stored.
    expect(await onboardingActions.submitOnboardingAction(token, { status: "idle" }, onboardingForm({ hp_extra_info: "spam" }))).toMatchObject({ status: "success" });
    expect(await onboardingActions.submitOnboardingAction(token, { status: "idle" }, onboardingForm({ startedAt: String(Date.now()) }))).toMatchObject({ status: "success" });
    expect(await onboardingActions.submitOnboardingAction(token, { status: "idle" }, form({ ...ANSWERS }))).toMatchObject({ status: "success" });
    expect((await col("onboarding_requests").findOne({ _id: new ObjectId(id) }))!.status).toBe("open");

    expect(await onboardingActions.submitOnboardingAction("not-a-token", { status: "idle" }, onboardingForm())).toMatchObject({ status: "error" });
    expect(await onboardingActions.submitOnboardingAction("a".repeat(40), { status: "idle" }, onboardingForm())).toMatchObject({ status: "error", message: expect.stringContaining("no longer active") });
    expect(await onboarding.findPublicOnboarding("a".repeat(40))).toBeNull();
    expect(await onboarding.findPublicOnboarding("../../etc")).toBeNull();

    expect((await onboardingActions.cancelOnboardingAction(id)).ok).toBe(true);
    expect(await onboarding.findPublicOnboarding(token)).toBeNull();
    expect(await onboardingActions.submitOnboardingAction(token, { status: "idle" }, onboardingForm())).toMatchObject({ status: "error", message: expect.stringContaining("no longer active") });
    expect(await onboardingActions.cancelOnboardingAction(id)).toMatchObject({ error: expect.any(String) });
  });

  it("an old open tab submits fine", async () => {
    const { token } = await createLink({ businessName: "Slow Co" });
    const result = await onboardingActions.submitOnboardingAction(token, { status: "idle" }, onboardingForm({ startedAt: String(Date.now() - 30 * 24 * 60 * 60 * 1000) }));
    expect(result).toEqual({ status: "success" });
  });

  it("two submits at the same moment create only one assistant", async () => {
    const { id, token } = await createLink({ businessName: "Race Co" });
    const before = await col("assistants").countDocuments();
    const { answers } = onboarding.parseOnboardingForm(onboardingForm({ businessName: "Race Co" }));
    const results = await Promise.all([onboarding.completeOnboarding(token, answers!, null), onboarding.completeOnboarding(token, answers!, null), onboarding.completeOnboarding(token, answers!, null)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await col("assistants").countDocuments()).toBe(before + 1);
    const doc = (await col("onboarding_requests").findOne({ _id: new ObjectId(id) }))!;
    expect(await col("assistants").countDocuments({ _id: doc.assistantId })).toBe(1);
  });

  it("rate-limits repeated submits from one visitor", async () => {
    rateLimitTestHooks.reset();
    const { token } = await createLink({ businessName: "Limited Co" });
    ctx.ip = "192.0.2.77";
    for (let i = 0; i < 10; i++) await onboardingActions.submitOnboardingAction(token, { status: "idle" }, onboardingForm({ leadEmail: "bad" }));
    const blocked = await onboardingActions.submitOnboardingAction(token, { status: "idle" }, onboardingForm({ leadEmail: "bad" }));
    // Invalid forms are rejected before the limiter; a valid one now hits it.
    expect(blocked).toMatchObject({ status: "error", fieldErrors: expect.any(Object) });
    for (let i = 0; i < 10; i++) await onboardingActions.submitOnboardingAction("b".repeat(40), { status: "idle" }, onboardingForm());
    const limited = await onboardingActions.submitOnboardingAction(token, { status: "idle" }, onboardingForm());
    expect(limited).toMatchObject({ status: "error", message: expect.stringContaining("Too many attempts") });
    expect((await col("onboarding_requests").findOne({ token }))!.status).toBe("open");
  });
});

/* ================================================================== */

async function makeAssistant(name: string) {
  const result = await assistantActions.saveAssistantAction(null, {}, form({ name, knowledge: "Services: test.", dailyMessageLimit: "300", notifyEmail: `${name.toLowerCase().replace(/\W+/g, "")}@example.com` }));
  expect(result.ok, result.error).toBe(true);
  const id = result.redirectTo!.split("/").pop()!;
  const doc = (await col("assistants").findOne({ _id: new ObjectId(id) }))!;
  return { id, publicId: doc.publicId as string };
}

/** A visitor chat through the real chat engine (scripted mode): message → name → contact. */
async function visitorChat(publicId: string, need: string, name?: string, contact?: string) {
  const assistant = (await assistants.findPublicAssistant(publicId))!;
  const ip = `192.0.2.${ipCounter++ % 250}`;
  const first = await chat.handleChatMessage({ assistant, conversationKey: null, message: need, pageUrl: null, origin: null, ip });
  if (!first.ok) throw new Error("chat failed");
  if (name) await chat.handleChatMessage({ assistant, conversationKey: first.conversationKey, message: name, pageUrl: null, origin: null, ip });
  if (contact) await chat.handleChatMessage({ assistant, conversationKey: first.conversationKey, message: contact, pageUrl: null, origin: null, ip });
  return first.conversationId;
}

describe("client portal", () => {
  it("shows only its own assistant's numbers, leads and transcripts", async () => {
    rateLimitTestHooks.reset();
    const mine = await makeAssistant("Portal Plumbing");
    const other = await makeAssistant("Other Dental");
    const leadChat = await visitorChat(mine.publicId, "Leaking pipe in the kitchen", "Sarah Lee", "+1 555 222 3333");
    await visitorChat(mine.publicId, "Do you work weekends?");
    await visitorChat(mine.publicId, "I need a quote", "=SUM(A1)", "eve@example.com");
    const otherChat = await visitorChat(other.publicId, "Teeth whitening price?", "Tom Other", "tom@other.example");

    expect(await portal.findPortal("a".repeat(40))).toBeNull();
    expect((await portalActions.rotatePortalLinkAction(mine.id)).message).toBe("Portal link created.");
    expect((await portalActions.rotatePortalLinkAction(other.id)).ok).toBe(true);
    const link = (await portal.getPortalLink(mine.id))!;
    expect(link.token).toMatch(/^[0-9a-f]{40}$/);
    expect(link.token).not.toBe((await portal.getPortalLink(other.id))!.token);

    const found = (await portal.findPortal(link.token))!;
    expect(found).toMatchObject({ name: "Portal Plumbing", status: "active", notifyEmail: "portalplumbing@example.com" });
    expect(await portal.getPortalMonthStats(found.assistantId)).toMatchObject({ conversations: 3, leads: 2, visitorMessages: 7 });

    const leads = await portal.listPortalLeads(found.assistantId);
    expect(leads.map((l) => l.name).sort()).toEqual(["=SUM(A1)", "Sarah Lee"]);
    // Scripted chats have no summary: the visitor's first message stands in as "what they need".
    expect(leads.find((l) => l.name === "Sarah Lee")).toMatchObject({ phone: "+1 555 222 3333", conversationId: leadChat, need: "Leaking pipe in the kitchen" });
    expect(leads.some((l) => l.name === "Tom Other")).toBe(false);
    expect(await portal.countPortalLeads(found.assistantId)).toBe(2);

    const chats = await portal.listPortalChats(found.assistantId);
    expect(chats).toHaveLength(3);
    expect(chats.some((c) => c.preview.includes("Teeth"))).toBe(false);

    const transcript = (await portal.getPortalTranscript(found.assistantId, leadChat))!;
    expect(transcript.lead).toMatchObject({ name: "Sarah Lee" });
    expect(transcript.messages.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant", "user", "assistant"]);
    // Another client's conversation id (or garbage) is never found through this portal.
    expect(await portal.getPortalTranscript(found.assistantId, otherChat)).toBeNull();
    expect(await portal.getPortalTranscript(found.assistantId, "nope")).toBeNull();

    // CSV: only this portal's leads, formula injection neutralised, unknown tokens 404.
    const csvResponse = await exportRoute.GET(new Request("http://localhost/portal/x/export"), { params: Promise.resolve({ token: link.token }) });
    expect(csvResponse.status).toBe(200);
    expect(csvResponse.headers.get("content-type")).toContain("text/csv");
    expect(csvResponse.headers.get("content-disposition")).toMatch(/^attachment; filename="portal-plumbing-leads-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(csvResponse.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    const csv = await csvResponse.text();
    expect(csv).toContain('"captured_at_utc","name","phone","email","what_they_need"');
    // Cells starting with = + - @ get an apostrophe (formula-injection guard, same as the admin export).
    expect(csv).toContain(`"Sarah Lee","'+1 555 222 3333","","Leaking pipe in the kitchen"`);
    expect(csv).toContain(`"'=SUM(A1)"`);
    expect(csv).not.toContain("Tom Other");
    const missing = await exportRoute.GET(new Request("http://localhost/portal/x/export"), { params: Promise.resolve({ token: "c".repeat(40) }) });
    expect(missing.status).toBe(404);

    // Paused assistants still show their history to the client.
    await assistantActions.setAssistantStatusAction(mine.id, "paused");
    expect((await portal.findPortal(link.token))?.status).toBe("paused");

    // A new link replaces the old one at once.
    expect((await portalActions.rotatePortalLinkAction(mine.id)).message).toContain("old link no longer works");
    expect(await portal.findPortal(link.token)).toBeNull();
    const fresh = (await portal.getPortalLink(mine.id))!;
    expect(fresh.token).not.toBe(link.token);
    expect((await portal.findPortal(fresh.token))?.name).toBe("Portal Plumbing");
    expect(await col("portal_links").countDocuments({ assistantId: new ObjectId(mine.id) })).toBe(1);

    // Deleting the assistant removes its portal link.
    expect((await assistantActions.deleteAssistantAction(mine.id)).ok).toBe(true);
    expect(await portal.findPortal(fresh.token)).toBeNull();
    expect(await col("portal_links").countDocuments({ assistantId: new ObjectId(mine.id) })).toBe(0);
    expect((await portal.findPortal((await portal.getPortalLink(other.id))!.token))?.name).toBe("Other Dental");
  });

  it("only admins manage portal links", async () => {
    const { id } = await makeAssistant("Locked Portal Co");
    ctx.role = "viewer";
    await expect(portalActions.rotatePortalLinkAction(id)).rejects.toMatchObject({ url: "/admin?notice=forbidden" });
    expect(await portal.getPortalLink(id)).toBeNull();
    ctx.role = "superadmin";
    expect(await portalActions.rotatePortalLinkAction("bad")).toMatchObject({ error: "Invalid assistant." });
    expect(await portalActions.rotatePortalLinkAction(new ObjectId().toHexString())).toMatchObject({ error: "This assistant no longer exists." });
  });
});
