/**
 * MongoDB collections, document validators and indexes for WebAIAutomation.
 *
 * Single source of truth, shared by:
 *  - `npm run db:setup` (scripts/db-setup.mjs) — creates collections, applies validators and indexes;
 *  - the app (src/lib/server/mongodb.ts) — ensures indexes exist once per server process.
 *
 * Plain JavaScript (not TypeScript) so the setup script can import it with plain Node.
 */

export const COLLECTIONS = Object.freeze({
  leads: "leads",
  leadNotes: "lead_notes",
  rateLimits: "rate_limits",
  adminUsers: "admin_users",
  messages: "messages",
  messageReplies: "message_replies",
  subscribers: "subscribers",
  toolSubmissions: "tool_submissions",
  clients: "clients",
  invoices: "invoices",
  counters: "counters",
  settings: "settings",
  activity: "activity",
  analyticsDaily: "analytics_daily",
  analyticsVisitors: "analytics_visitors",
  assistants: "assistants",
  chatConversations: "chat_conversations",
  posts: "posts",
  postCategories: "post_categories",
  onboardingRequests: "onboarding_requests",
  portalLinks: "portal_links",
  // GridFS bucket "media" (uploaded images): the driver manages media.files + media.chunks.
  mediaFiles: "media.files",
});

export const LEAD_KINDS = ["service", "sponsor"];
export const LEAD_STATUS_VALUES = ["new", "contacted", "qualified", "proposal_sent", "won", "lost"];
export const CONTACT_METHOD_VALUES = ["email", "whatsapp", "phone"];
export const NOTIFICATION_STATUS_VALUES = ["pending", "sending", "sent", "failed", "not_configured"];
export const ADMIN_ROLE_VALUES = ["admin", "viewer"];
export const MESSAGE_STATUS_VALUES = ["new", "read", "replied", "archived"];
export const SUBSCRIBER_STATUS_VALUES = ["subscribed", "unsubscribed"];
export const SUBMISSION_STATUS_VALUES = ["pending", "approved", "rejected"];
export const CLIENT_STATUS_VALUES = ["active", "paused", "cancelled"];
export const INVOICE_STATUS_VALUES = ["draft", "sent", "paid", "void"];
export const CURRENCY_VALUES = ["USD", "GBP", "AUD", "EUR", "CAD"];
export const ANALYTICS_KIND_VALUES = ["pv", "uv", "ev", "ref"];
export const ASSISTANT_STATUS_VALUES = ["active", "paused"];
export const WIDGET_POSITION_VALUES = ["right", "left"];
export const CHAT_MODE_VALUES = ["ai", "basic"];
export const CHAT_BASIC_STEP_VALUES = ["none", "ask_name", "ask_contact", "done"];
export const POST_STATUS_VALUES = ["draft", "published", "scheduled", "private", "trash"];
export const ONBOARDING_STATUS_VALUES = ["open", "submitted", "cancelled"];
export const POST_FORMAT_VALUES = ["standard", "image", "gallery", "video", "quote", "link"];

const string = (maxLength, extra = {}) => ({ bsonType: "string", maxLength, ...extra });
const nullableString = (maxLength) => ({ bsonType: ["string", "null"], maxLength });
const nullableDate = { bsonType: ["date", "null"] };
const ipHash = { bsonType: ["string", "null"], pattern: "^[0-9a-f]{32}$" };
const money = { bsonType: ["int", "long", "double"], minimum: 0 };
/** An image reference (URL to an uploaded file), never the file itself. */
const IMAGE_FIELD = { bsonType: ["object", "null"], additionalProperties: false, required: ["url", "alt", "caption", "width", "height"], properties: { url: string(500, { minLength: 1 }), alt: string(300), caption: string(300), width: { bsonType: ["int", "long", "null"] }, height: { bsonType: ["int", "long", "null"] } } };
/** Builds a strict `$jsonSchema` validator where every listed property is required. */
const strictObject = (properties) => ({
  $jsonSchema: { bsonType: "object", additionalProperties: false, required: Object.keys(properties), properties },
});

/** @type {{ name: string; validator: Record<string, unknown>; indexes: { key: Record<string, 1 | -1>; name: string; unique?: boolean; expireAfterSeconds?: number; partialFilterExpression?: Record<string, unknown> }[] }[]} */
export const COLLECTION_SPECS = [
  {
    name: COLLECTIONS.leads,
    validator: {
      $jsonSchema: {
        bsonType: "object",
        additionalProperties: false,
        required: [
          "_id",
          "reference",
          "kind",
          "status",
          "fullName",
          "email",
          "company",
          "website",
          "category",
          "budget",
          "description",
          "contactMethod",
          "phone",
          "sourcePath",
          "ipHash",
          "userAgent",
          "notificationStatus",
          "createdAt",
          "updatedAt",
        ],
        properties: {
          _id: { bsonType: "objectId" },
          reference: string(20, { pattern: "^WAA-[A-Z2-9]{6}$" }),
          kind: { enum: LEAD_KINDS },
          status: { enum: LEAD_STATUS_VALUES },
          fullName: string(120, { minLength: 2 }),
          email: string(254, { minLength: 3 }),
          company: string(160, { minLength: 2 }),
          website: nullableString(300),
          category: string(60),
          budget: string(30),
          description: string(4000, { minLength: 30 }),
          contactMethod: { enum: CONTACT_METHOD_VALUES },
          phone: nullableString(32),
          sourcePath: nullableString(200),
          // Keyed hash of the visitor IP. Raw IPs are never stored.
          ipHash: { bsonType: ["string", "null"], pattern: "^[0-9a-f]{32}$" },
          userAgent: nullableString(300),
          notificationStatus: { enum: NOTIFICATION_STATUS_VALUES },
          // Auto-reply ("we received your request") sent to the lead. Optional: older leads don't have it.
          confirmationStatus: { enum: NOTIFICATION_STATUS_VALUES },
          createdAt: { bsonType: "date" },
          updatedAt: { bsonType: "date" },
        },
      },
    },
    indexes: [
      { key: { reference: 1 }, name: "reference_unique", unique: true },
      { key: { createdAt: -1 }, name: "created_desc" },
      { key: { status: 1, createdAt: -1 }, name: "status_created" },
      { key: { email: 1, createdAt: -1 }, name: "email_created" },
    ],
  },
  {
    name: COLLECTIONS.leadNotes,
    validator: {
      $jsonSchema: {
        bsonType: "object",
        additionalProperties: false,
        required: ["_id", "leadId", "leadReference", "body", "author", "createdAt"],
        properties: {
          _id: { bsonType: "objectId" },
          leadId: { bsonType: "objectId" },
          leadReference: string(20),
          body: string(4000, { minLength: 1 }),
          author: string(60, { minLength: 1 }),
          createdAt: { bsonType: "date" },
        },
      },
    },
    indexes: [{ key: { leadId: 1, createdAt: -1 }, name: "lead_created" }],
  },
  {
    name: COLLECTIONS.rateLimits,
    validator: {
      $jsonSchema: {
        bsonType: "object",
        additionalProperties: false,
        required: ["_id", "count", "expiresAt"],
        properties: {
          // e.g. "inquiry:ip:<hash>" — never contains a raw IP or email.
          _id: string(200),
          count: { bsonType: ["int", "long"], minimum: 1 },
          expiresAt: { bsonType: "date" },
        },
      },
    },
    // TTL: MongoDB deletes each counter shortly after its window ends.
    indexes: [{ key: { expiresAt: 1 }, name: "expires_ttl", expireAfterSeconds: 0 }],
  },
  {
    name: COLLECTIONS.adminUsers,
    validator: strictObject({
      _id: { bsonType: "objectId" },
      email: string(254, { minLength: 3 }),
      name: string(80, { minLength: 1 }),
      role: { enum: ADMIN_ROLE_VALUES },
      // scrypt$N$r$p$salt$hash — never a plain password.
      passwordHash: string(300, { pattern: "^scrypt\\$" }),
      active: { bsonType: "bool" },
      // Bumped on password reset, role change or deactivation: invalidates existing sessions.
      sessionVersion: { bsonType: ["int", "long"], minimum: 1 },
      lastLoginAt: nullableDate,
      createdBy: string(254),
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    }),
    indexes: [{ key: { email: 1 }, name: "email_unique", unique: true }],
  },
  {
    name: COLLECTIONS.messages,
    validator: strictObject({
      _id: { bsonType: "objectId" },
      reference: string(20, { pattern: "^MSG-[A-Z2-9]{6}$" }),
      name: string(120, { minLength: 2 }),
      email: string(254, { minLength: 3 }),
      topic: string(40),
      message: string(4000, { minLength: 20 }),
      status: { enum: MESSAGE_STATUS_VALUES },
      sourcePath: nullableString(200),
      ipHash,
      userAgent: nullableString(300),
      notificationStatus: { enum: NOTIFICATION_STATUS_VALUES },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    }),
    indexes: [
      { key: { reference: 1 }, name: "reference_unique", unique: true },
      { key: { status: 1, createdAt: -1 }, name: "status_created" },
      { key: { createdAt: -1 }, name: "created_desc" },
    ],
  },
  {
    // Email replies sent from the admin to contact-form messages (always from the site's own address).
    name: COLLECTIONS.messageReplies,
    validator: strictObject({
      _id: { bsonType: "objectId" },
      messageId: { bsonType: "objectId" },
      // Random key per draft: a double submit can't store (or send) the same reply twice.
      requestKey: string(64, { pattern: "^[0-9a-f-]{36}$" }),
      from: string(320),
      to: string(254, { minLength: 3 }),
      subject: string(200),
      body: string(5000, { minLength: 1 }),
      sentBy: string(400),
      sentAt: { bsonType: "date" },
    }),
    indexes: [
      { key: { requestKey: 1 }, name: "request_key_unique", unique: true },
      { key: { messageId: 1, sentAt: 1 }, name: "message_sent" },
    ],
  },
  {
    name: COLLECTIONS.subscribers,
    validator: strictObject({
      _id: { bsonType: "objectId" },
      email: string(254, { minLength: 3 }),
      status: { enum: SUBSCRIBER_STATUS_VALUES },
      source: nullableString(200),
      // Random token for the unsubscribe link in every email.
      token: string(64, { pattern: "^[0-9a-f]{32}$" }),
      ipHash,
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
      unsubscribedAt: nullableDate,
    }),
    indexes: [
      { key: { email: 1 }, name: "email_unique", unique: true },
      { key: { token: 1 }, name: "token_unique", unique: true },
      { key: { status: 1, createdAt: -1 }, name: "status_created" },
    ],
  },
  {
    name: COLLECTIONS.toolSubmissions,
    validator: strictObject({
      _id: { bsonType: "objectId" },
      reference: string(20, { pattern: "^SUB-[A-Z2-9]{6}$" }),
      toolName: string(80, { minLength: 2 }),
      website: string(300),
      category: string(60),
      pricing: { enum: ["Free", "Freemium", "Paid"] },
      description: string(2000, { minLength: 40 }),
      email: string(254, { minLength: 3 }),
      relationship: nullableString(40),
      status: { enum: SUBMISSION_STATUS_VALUES },
      reviewNote: nullableString(1000),
      reviewedBy: nullableString(254),
      ipHash,
      userAgent: nullableString(300),
      notificationStatus: { enum: NOTIFICATION_STATUS_VALUES },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    }),
    indexes: [
      { key: { reference: 1 }, name: "reference_unique", unique: true },
      { key: { status: 1, createdAt: -1 }, name: "status_created" },
    ],
  },
  {
    name: COLLECTIONS.clients,
    validator: strictObject({
      _id: { bsonType: "objectId" },
      name: string(160, { minLength: 2 }),
      contactName: string(120, { minLength: 2 }),
      email: string(254, { minLength: 3 }),
      phone: nullableString(32),
      country: nullableString(60),
      website: nullableString(300),
      address: nullableString(500),
      plan: string(80, { minLength: 1 }),
      currency: { enum: CURRENCY_VALUES },
      // Amounts are stored in minor units (cents/pence) to avoid rounding errors.
      monthlyFee: money,
      setupFee: money,
      billingDay: { bsonType: ["int", "long"], minimum: 1, maximum: 28 },
      status: { enum: CLIENT_STATUS_VALUES },
      startDate: { bsonType: "date" },
      paymentLink: nullableString(500),
      notes: nullableString(4000),
      leadId: { bsonType: ["objectId", "null"] },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    }),
    indexes: [
      { key: { status: 1, name: 1 }, name: "status_name" },
      { key: { leadId: 1 }, name: "lead" },
    ],
  },
  {
    name: COLLECTIONS.invoices,
    validator: strictObject({
      _id: { bsonType: "objectId" },
      number: string(40, { minLength: 3 }),
      clientId: { bsonType: "objectId" },
      client: {
        bsonType: "object",
        additionalProperties: false,
        required: ["name", "contactName", "email", "address"],
        properties: { name: string(160), contactName: string(120), email: string(254), address: nullableString(500) },
      },
      // "YYYY-MM" for a monthly retainer invoice, null for a one-off invoice.
      period: { bsonType: ["string", "null"], pattern: "^[0-9]{4}-(0[1-9]|1[0-2])$" },
      items: {
        bsonType: "array",
        minItems: 1,
        maxItems: 30,
        items: {
          bsonType: "object",
          additionalProperties: false,
          required: ["description", "quantity", "unitAmount"],
          properties: {
            description: string(300, { minLength: 1 }),
            quantity: { bsonType: ["int", "long", "double"], minimum: 0 },
            unitAmount: money,
          },
        },
      },
      total: money,
      currency: { enum: CURRENCY_VALUES },
      status: { enum: INVOICE_STATUS_VALUES },
      issueDate: { bsonType: "date" },
      dueDate: { bsonType: "date" },
      sentAt: nullableDate,
      paidAt: nullableDate,
      paymentMethod: nullableString(40),
      paymentReference: nullableString(120),
      paymentLink: nullableString(500),
      // Unguessable token for the client-facing invoice link.
      publicToken: string(64, { pattern: "^[0-9a-f]{40}$" }),
      notes: nullableString(2000),
      createdBy: string(254),
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    }),
    indexes: [
      { key: { number: 1 }, name: "number_unique", unique: true },
      { key: { publicToken: 1 }, name: "token_unique", unique: true },
      { key: { clientId: 1, issueDate: -1 }, name: "client_issued" },
      { key: { status: 1, dueDate: 1 }, name: "status_due" },
      { key: { paidAt: -1 }, name: "paid_desc" },
      // One retainer invoice per client per month, so "generate monthly invoices" is safe to repeat.
      { key: { clientId: 1, period: 1 }, name: "client_period_unique", unique: true, partialFilterExpression: { period: { $type: "string" } } },
    ],
  },
  {
    name: COLLECTIONS.counters,
    validator: strictObject({ _id: string(60), seq: { bsonType: ["int", "long"], minimum: 1 } }),
    indexes: [],
  },
  {
    name: COLLECTIONS.settings,
    validator: {
      $jsonSchema: {
        bsonType: "object",
        required: ["_id", "updatedAt"],
        properties: { _id: string(40), updatedAt: { bsonType: "date" }, updatedBy: string(254) },
      },
    },
    indexes: [],
  },
  {
    name: COLLECTIONS.activity,
    validator: strictObject({
      _id: { bsonType: "objectId" },
      at: { bsonType: "date" },
      actor: string(254),
      action: string(60),
      summary: string(300),
      href: nullableString(200),
    }),
    // Keep one year of activity history.
    indexes: [{ key: { at: 1 }, name: "at_ttl", expireAfterSeconds: 365 * 24 * 60 * 60 }],
  },
  {
    name: COLLECTIONS.analyticsDaily,
    validator: strictObject({
      // "<date>|<kind>|<key>", e.g. "2026-11-25|pv|/tools/claude"
      _id: string(300),
      date: string(10, { pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" }),
      kind: { enum: ANALYTICS_KIND_VALUES },
      key: string(260),
      count: { bsonType: ["int", "long"], minimum: 1 },
      expiresAt: { bsonType: "date" },
    }),
    indexes: [
      { key: { kind: 1, date: 1 }, name: "kind_date" },
      // Keep roughly 13 months of daily counters.
      { key: { expiresAt: 1 }, name: "expires_ttl", expireAfterSeconds: 0 },
    ],
  },
  {
    name: COLLECTIONS.analyticsVisitors,
    validator: strictObject({
      // "<date>|<daily-rotating hash of IP + user agent>" — no raw IP is stored.
      _id: string(80),
      expiresAt: { bsonType: "date" },
    }),
    indexes: [{ key: { expiresAt: 1 }, name: "expires_ttl", expireAfterSeconds: 0 }],
  },
  {
    // AI chat assistants: one per client website (or the owner's own site).
    name: COLLECTIONS.assistants,
    validator: strictObject({
      _id: { bsonType: "objectId" },
      // Public id used in the embed code, e.g. ast_k3j9x0q2m7v4b8n1.
      publicId: string(20, { pattern: "^ast_[a-z0-9]{16}$" }),
      // null = the owner's own website.
      clientId: { bsonType: ["objectId", "null"] },
      name: string(80, { minLength: 2 }),
      status: { enum: ASSISTANT_STATUS_VALUES },
      greeting: string(300, { minLength: 1 }),
      knowledge: string(20000),
      instructions: string(2000),
      quickReplies: { bsonType: "array", maxItems: 4, items: string(80, { minLength: 1 }) },
      notifyEmail: nullableString(254),
      // Websites allowed to use the widget, e.g. "https://mikesplumbing.com". Empty = any website.
      allowedOrigins: { bsonType: "array", maxItems: 10, items: string(200, { minLength: 8 }) },
      accentColor: string(7, { pattern: "^#[0-9a-fA-F]{6}$" }),
      position: { enum: WIDGET_POSITION_VALUES },
      // Cost control: visitor messages answered per day.
      dailyMessageLimit: { bsonType: ["int", "long"], minimum: 10, maximum: 5000 },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    }),
    indexes: [
      { key: { publicId: 1 }, name: "public_id_unique", unique: true },
      { key: { clientId: 1 }, name: "client" },
    ],
  },
  {
    name: COLLECTIONS.chatConversations,
    validator: strictObject({
      _id: { bsonType: "objectId" },
      assistantId: { bsonType: "objectId" },
      // Random secret held by the visitor's browser; needed to continue the chat.
      key: string(64, { pattern: "^[A-Za-z0-9_-]{32,64}$" }),
      messages: {
        bsonType: "array",
        maxItems: 120,
        items: {
          bsonType: "object",
          additionalProperties: false,
          required: ["role", "text", "at"],
          properties: { role: { enum: ["user", "assistant"] }, text: string(4000), at: { bsonType: "date" } },
        },
      },
      userMessages: { bsonType: ["int", "long"], minimum: 0 },
      lead: {
        bsonType: ["object", "null"],
        additionalProperties: false,
        required: ["name", "email", "phone", "need", "capturedAt"],
        properties: {
          name: string(120, { minLength: 1 }),
          email: nullableString(254),
          phone: nullableString(32),
          need: string(1500),
          capturedAt: { bsonType: "date" },
        },
      },
      leadNotificationStatus: { enum: [...NOTIFICATION_STATUS_VALUES, "none"] },
      mode: { enum: CHAT_MODE_VALUES },
      basicStep: { enum: CHAT_BASIC_STEP_VALUES },
      // Name given in the scripted flow before a phone/email arrives.
      draftName: nullableString(120),
      pageUrl: nullableString(500),
      origin: nullableString(200),
      ipHash,
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    }),
    indexes: [
      { key: { key: 1 }, name: "key_unique", unique: true },
      { key: { assistantId: 1, createdAt: -1 }, name: "assistant_created" },
      { key: { assistantId: 1, "lead.capturedAt": -1 }, name: "assistant_leads", partialFilterExpression: { lead: { $type: "object" } } },
    ],
  },
  {
    // Articles written in the admin (Website → Posts). The original articles stay in src/data and are not stored here.
    name: COLLECTIONS.posts,
    validator: strictObject({
      _id: { bsonType: "objectId" },
      title: string(200, { minLength: 1 }),
      slug: string(120, { pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" }),
      excerpt: string(500),
      // Rich-text body as sanitised editor JSON (rendered without raw HTML), plus plain text for search and reading time.
      content: { bsonType: "object" },
      contentText: string(300000),
      featuredImage: IMAGE_FIELD,
      gallery: { bsonType: "array", maxItems: 30, items: IMAGE_FIELD },
      categories: { bsonType: "array", maxItems: 10, items: string(60, { minLength: 1 }) },
      tags: { bsonType: "array", maxItems: 20, items: string(40, { minLength: 1 }) },
      status: { enum: POST_STATUS_VALUES },
      // Status before the post was moved to Trash, so Restore puts it back.
      statusBeforeTrash: { enum: [...POST_STATUS_VALUES, null] },
      visibility: { enum: ["public", "private"] },
      authorId: string(60, { minLength: 1 }),
      authorName: string(120, { minLength: 1 }),
      // Published or scheduled moment (UTC). Public pages show a post only when status allows it and this is in the past.
      publishedAt: nullableDate,
      deletedAt: nullableDate,
      postFormat: { enum: POST_FORMAT_VALUES },
      formatUrl: nullableString(500),
      allowComments: { bsonType: "bool" },
      allowTrackbacks: { bsonType: "bool" },
      isFeatured: { bsonType: "bool" },
      readingTime: { bsonType: ["int", "long"], minimum: 1 },
      internalNotes: string(4000),
      relatedSlugs: { bsonType: "array", maxItems: 6, items: string(120) },
      seo: {
        bsonType: "object",
        additionalProperties: false,
        required: ["title", "description", "focusKeyword", "additionalKeywords", "canonicalUrl", "robotsIndex", "robotsFollow", "ogTitle", "ogDescription", "ogImage", "twitterTitle", "twitterDescription", "twitterImage"],
        properties: {
          title: string(200),
          description: string(400),
          focusKeyword: string(100),
          additionalKeywords: { bsonType: "array", maxItems: 10, items: string(100) },
          canonicalUrl: nullableString(500),
          robotsIndex: { bsonType: "bool" },
          robotsFollow: { bsonType: "bool" },
          ogTitle: string(200),
          ogDescription: string(400),
          ogImage: nullableString(500),
          twitterTitle: string(200),
          twitterDescription: string(400),
          twitterImage: nullableString(500),
        },
      },
      createdBy: string(254),
      updatedBy: string(254),
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    }),
    indexes: [
      { key: { slug: 1 }, name: "slug_unique", unique: true },
      { key: { status: 1, publishedAt: -1 }, name: "status_published" },
      { key: { createdAt: -1 }, name: "created_desc" },
      { key: { updatedAt: -1 }, name: "updated_desc" },
      { key: { publishedAt: -1 }, name: "published_desc" },
      { key: { categories: 1 }, name: "categories" },
    ],
  },
  {
    // Categories created in the admin, in addition to the built-in article categories in src/data/categories.ts.
    name: COLLECTIONS.postCategories,
    validator: strictObject({
      _id: { bsonType: "objectId" },
      slug: string(60, { pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" }),
      name: string(60, { minLength: 2 }),
      createdBy: string(254),
      createdAt: { bsonType: "date" },
    }),
    indexes: [{ key: { slug: 1 }, name: "slug_unique", unique: true }],
  },
  {
    // Private onboarding links (/onboarding/<token>): the client fills in their business details after a deal.
    name: COLLECTIONS.onboardingRequests,
    validator: strictObject({
      _id: { bsonType: "objectId" },
      token: string(64, { pattern: "^[0-9a-f]{40}$" }),
      clientId: { bsonType: ["objectId", "null"] },
      status: { enum: ONBOARDING_STATUS_VALUES },
      // Values shown pre-filled in the form (from the client record or typed by the admin).
      prefill: {
        bsonType: "object",
        additionalProperties: false,
        required: ["businessName", "website", "contactName", "email"],
        properties: { businessName: string(80), website: string(300), contactName: string(120), email: string(254) },
      },
      answers: {
        bsonType: ["object", "null"],
        additionalProperties: false,
        required: ["businessName", "website", "contactName", "phone", "services", "serviceArea", "hours", "faqs", "leadEmail", "brandColor", "notes"],
        properties: {
          businessName: string(80, { minLength: 2 }),
          website: nullableString(300),
          contactName: string(120, { minLength: 2 }),
          phone: nullableString(32),
          services: string(4000, { minLength: 1 }),
          serviceArea: string(500, { minLength: 1 }),
          hours: string(500, { minLength: 1 }),
          faqs: string(6000),
          leadEmail: string(254, { minLength: 3 }),
          brandColor: string(7, { pattern: "^#[0-9a-fA-F]{6}$" }),
          notes: string(2000),
        },
      },
      // The paused assistant draft created from the answers.
      assistantId: { bsonType: ["objectId", "null"] },
      notificationStatus: { enum: [...NOTIFICATION_STATUS_VALUES, "none"] },
      ipHash,
      createdBy: string(254),
      submittedAt: nullableDate,
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    }),
    indexes: [
      { key: { token: 1 }, name: "token_unique", unique: true },
      { key: { clientId: 1, createdAt: -1 }, name: "client_created" },
      { key: { createdAt: -1 }, name: "created_desc" },
    ],
  },
  {
    // Read-only client portal links (/portal/<token>), one per assistant. A new token replaces the old one.
    name: COLLECTIONS.portalLinks,
    validator: strictObject({
      _id: { bsonType: "objectId" },
      assistantId: { bsonType: "objectId" },
      token: string(64, { pattern: "^[0-9a-f]{40}$" }),
      createdBy: string(254),
      createdAt: { bsonType: "date" },
    }),
    indexes: [
      { key: { assistantId: 1 }, name: "assistant_unique", unique: true },
      { key: { token: 1 }, name: "token_unique", unique: true },
    ],
  },
  {
    // GridFS file records for uploaded images. The driver owns this shape, so the validator only requires an object.
    name: COLLECTIONS.mediaFiles,
    validator: { $jsonSchema: { bsonType: "object" } },
    indexes: [
      { key: { "metadata.key": 1 }, name: "key_unique", unique: true, partialFilterExpression: { "metadata.key": { $type: "string" } } },
      { key: { uploadDate: -1 }, name: "uploaded_desc" },
    ],
  },
];
/** Creates any missing indexes. Safe to run repeatedly; needs only the `readWrite` role. */
export async function ensureIndexes(db) {
  for (const spec of COLLECTION_SPECS) {
    if (spec.indexes.length > 0) await db.collection(spec.name).createIndexes(spec.indexes);
  }
}

/**
 * Creates missing collections with their validators, updates validators on
 * existing collections, and creates indexes. Never drops or rewrites data.
 * Updating a validator (collMod) needs the `dbAdmin` or `dbOwner` role.
 * @returns {Promise<string[]>} log lines describing what was done
 */
export async function setupDatabase(db) {
  const log = [];
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const spec of COLLECTION_SPECS) {
    if (existing.has(spec.name)) {
      await db.command({ collMod: spec.name, validator: spec.validator, validationLevel: "strict", validationAction: "error" });
      log.push(`updated validator: ${spec.name}`);
    } else {
      await db.createCollection(spec.name, { validator: spec.validator, validationLevel: "strict", validationAction: "error" });
      log.push(`created collection: ${spec.name}`);
    }
    if (spec.indexes.length > 0) {
      const names = await db.collection(spec.name).createIndexes(spec.indexes);
      log.push(`indexes on ${spec.name}: ${names.join(", ")}`);
    }
  }
  return log;
}
