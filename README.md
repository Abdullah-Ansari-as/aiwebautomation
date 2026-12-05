# WebAIAutomation

AI automation agency website + business dashboard: an AI tools directory, guides, blog and free utilities that attract visitors, plus monthly service plans, lead capture, a client & invoicing system with MRR tracking, team logins and built-in analytics. Built with Next.js 16 (App Router, Cache Components), TypeScript, MongoDB, Tailwind CSS v4, Framer Motion and Lucide.

## Quick start (local)

```bash
npm install
npm run db:local     # terminal 1: local MongoDB in ./.data/mongo (or use MongoDB Atlas)
npm run db:setup     # once: collections, validators, indexes
npm run dev          # terminal 2: http://localhost:3000
```

Copy `.env.example` to `.env.local` first and fill in at least `MONGODB_URI`, `AUTH_SECRET`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Then sign in at **http://localhost:3000/admin/login** with `ADMIN_EMAIL` + `ADMIN_PASSWORD`; that account is the **super admin**.

## Scripts

```bash
npm install        # install dependencies
npm run dev        # dev server at http://localhost:3000
npm run build      # production build (prerenders all pages)
npm start          # serve the production build
npm run lint       # ESLint
npm run typecheck  # TypeScript
npm run covers     # generate cover images for new articles/guides (add --force to regenerate)
npm test           # Vitest suite against a throwaway MongoDB (see "Tests")
npm run db:setup   # create MongoDB collections, validators and indexes (safe to re-run)
npm run db:local   # local MongoDB for development (data in ./.data/mongo)
npm run email:test # send one real test email through Resend (optionally: -- you@example.com)
```

## Where things live

- `src/data/` — all content (tools, categories, articles, guides, utilities, navigation, site config, legal pages, admin sample data). Replace these with database/API calls later; pages only use the helpers.
- `src/app/(site)/` — public pages; `src/app/admin/` — the business dashboard (`noindex`, login required); `src/app/invoice/[token]` — the client-facing invoice page.
- `src/data/services.ts` — services, pricing packages, process, use cases and FAQs shown on `/services`.
- `src/lib/actions/` — Server Actions: public forms (quote, contact, newsletter, tool submission), admin login, team, leads, clients/invoices/settings, inbox.
- `src/lib/server/` — server-only data access (one module per collection: leads, clients, invoices, messages, subscribers, submissions, settings, analytics, admin users), rate limiting, email (Resend), notifications, CSV export.
- `src/proxy.ts` + `src/lib/auth/` — signed session cookie, roles (super admin / admin / viewer), scrypt password hashing, the `/admin` gate.
- `db/schema.mjs` — every MongoDB collection with its validator and indexes.
- `scripts/mongo-backup.sh`, `scripts/mongo-restore.sh` — backup/restore with mongodump/mongorestore.
- `deploy/` — nginx and systemd templates; `docs/ORACLE-CLOUD-DEPLOYMENT.md` — full server setup guide.
- `tests/` — Vitest tests for the database layer, rate limiting, admin auth and the inquiry form.
- `src/lib/seo.ts`, `src/lib/schema.ts` — metadata and JSON-LD builders. Canonical domain is set in `src/data/site.ts`.
- `src/lib/text-tools.ts` — the logic behind the free utilities (runs in the browser).

## Business dashboard (`/admin`)

| Section | What it does |
| --- | --- |
| **Overview** | MRR (monthly recurring revenue), collected this month, outstanding & overdue invoices, new leads, pipeline, visitors, revenue chart, activity log, setup checklist. |
| **Leads** | Quote and sponsor requests. Status pipeline, internal notes, CSV export, **Convert to client** (marks the lead Won). |
| **Clients** | Paying clients with plan, currency (USD/GBP/AUD/EUR/CAD), monthly fee, setup fee, billing day, status. Active clients' fees = MRR. |
| **AI assistants** | Website chat assistants for clients (the "AI Lead Response" plan): business info, greeting, colours, allowed websites, daily cost limit. One-line install code, live test chat, conversations, captured leads (emailed to the client), monthly report text. See below. |
| **Onboarding** | After a deal: create a private form link (from the client page or here), send it, and the client's answers (services, prices, area, hours, FAQs, lead email, brand colour) become a **paused** AI assistant. You get an email; review, **Activate**, send the install code. |
| **Invoices** | Line-item invoices, numbered `INV-2026-0001`. **Generate monthly invoices** creates one draft per active client per month (setup fee on the first; safe to repeat). Email to client (Resend) or copy the secure link; record payments (Payoneer, Wise, bank, Upwork…); void; overdue tracking. |
| **Client invoice page** | `/invoice/<token>` — unguessable link; client views, clicks **Pay now** (your Payoneer/Wise link) and saves as PDF. Drafts are never visible. |
| **Messages / Tool submissions / Subscribers** | Contact-form inbox, editorial review queue, newsletter list with CSV export and data deletion. On a message, admins write the **reply inside the dashboard**: it is sent through Resend always from `hannah@webaiautomation.com` (Reply-To the same address, original message quoted), whoever on the team sends it, and kept under the message (`message_replies`). Viewers can't send; 30 replies per person per hour; a double click sends once. *Open in my email app* is a plain `mailto:` link that sends from whatever account that computer's email app uses. |
| **Content / Analytics** | Everything published with 30-day views; built-in cookieless analytics (views, unique visitors, top pages, referrers, conversions). |
| **Team / Settings / My account** | Super admin adds **admin** (full business access) or **viewer** (read-only) logins; business & payment details printed on invoices; system status; password change. |

**Roles.** The super admin is `ADMIN_EMAIL` + `ADMIN_PASSWORD` from the environment and works even when the database is down. Team members live in `admin_users` with scrypt-hashed passwords; deactivating, resetting a password or changing a role signs that person out immediately. Every data read and action re-checks the session and role on the server.

## AI chat assistants

A client pastes one line before `</body>` on their website:

```html
<script src="https://YOUR-APP/widget.js" data-assistant="ast_xxxxxxxxxxxxxxxx" async></script>
```

- **Widget** (`public/widget.js`): plain JavaScript in a Shadow DOM (the host site's CSS can't break it), brand colour, suggested questions, history kept across pages, full-screen on phones, accessible (keyboard, Escape, live region). Any element with `data-waa-chat-open` opens it.
- **Replies** (`src/lib/server/chat.ts`, `ai-assistant.ts`): Claude (`claude-opus-5-5` by default; `AI_ASSISTANT_MODEL` to change) answers only from the business information entered in the admin and calls a `save_lead` tool when the visitor shares their name and phone/email. Without `ANTHROPIC_API_KEY`, if the API fails, or after the daily message limit, a scripted flow still collects name + contact details, so the widget never breaks.
- **Leads** are stored on the conversation and emailed (Resend) to the assistant's notify email, else the client's email. Email caps per visitor and per assistant stop inbox flooding.
- **Safety**: endpoints `/api/widget/config` and `/api/widget/chat` check the assistant's allowed websites (Origin, with www. twins), rate-limit per IP, cap visitor messages per conversation and AI messages per day, and never return the knowledge base or notify email to the browser.
- **Your own site**: on an assistant's page, *Show on my website* puts it on every public page (works as a live demo for prospects).

Run `npm run db:setup` after deploying this version (new collections `assistants`, `chat_conversations`).

### Client onboarding form and client portal

- **Onboarding form** `/onboarding/<token>` (`src/lib/server/onboarding.ts`): one-time private link, pre-filled from the client record. On submit it creates a paused assistant (knowledge built from the answers, leads emailed to the address the client gave, widget locked to their website, their brand colour) and emails the team. A link can be submitted once; a double submit can't create two assistants. Cancelled links stop working. Rate-limited, honeypot, no maximum form age (clients may leave the tab open for days).
- **Client portal** `/portal/<token>` (`src/lib/server/portal.ts`): read-only page per assistant, no login. Shows this month's chats, leads and visitor messages, every lead (name, phone, email, what they need, time), full chat transcripts and a CSV download (`/portal/<token>/export`). Every read is scoped to the assistant behind the token, so a link never shows another client's data. On the assistant's admin page: **Create portal link**, **Copy portal link**, **New link** (the old link stops working at once). Deleting the assistant deletes its link.
- Both pages are `noindex`, send no referrer, and are never cached.

Run `npm run db:setup` after deploying this version (new collections `onboarding_requests`, `portal_links`). The app also works before that (the collections are created on first use), just without the document validators.

### Pro Tools (paid) and Free Tools

- **Catalogue** `src/data/pro-tools.ts`: one place for the Pro Tool price (`PRO_TOOL_MONTHLY_PRICE`, $129/month), the "Most Popular" badge text and the tool list. A tool is `available` (has its own page) or `coming-soon` (card with "Request early access"). To launch a new one: set it to `available`, give it an `href` and add its page.
- **Pages**: `/pro-tools` (all paid tools), `/ai-lead-assistant` (product page: steps, features, portal preview, pricing, FAQ, Service/FAQ/Breadcrumb JSON-LD). "Start now" and "Request early access" open the quote form on `/services` with the tool preselected (`ai-lead-assistant`, `pro-tool-early-access`).
- **Free Tools** stay at `/free-ai-tools`; every card shows a "Free" badge and the pages carry a small Pro Tools banner.
- **Live demo button** on `/ai-lead-assistant` appears only when an assistant has *Show on my website* switched on.
- Navigation: header "Tools" dropdown (AI Lead Assistant with badge, Pro Tools, Free Tools, AI Tools Directory, Submit a Tool), mobile menu, footer, home page (Pro Tools section before Free Tools), search and sitemap.

## Posts (Website → Posts)

A WordPress-style editor for blog articles at **/admin/posts** (super admin and `admin` team members; viewers don't see it).

- **List**: All / Published / Draft / Scheduled / Trash with counts, search by title or slug, sort (newest, oldest, recently updated), 20 per page. Row actions: View/Preview, Edit, Duplicate, Trash, Restore, Delete permanently (only from Trash), each confirmed.
- **Editor** (`/admin/posts/new`, `/admin/posts/[id]/edit`): title, permalink (auto from the title, editable, unique, can't reuse a file-based article's slug), excerpt, Tiptap rich text (H2–H4, bold/italic/underline/strike, lists, links, quotes, code, tables, images with alt + caption, undo/redo), featured image, a reorderable gallery, categories (built-in + new), tags, Rank Math-style SEO (focus keyword, title/description, canonical, robots, Open Graph, Twitter, Google preview, analysis score), status/author/date/visibility, scheduling, post format, discussion settings, featured flag, related posts, internal notes. Unsaved changes are guarded.
- **Storage**: `posts` and `post_categories` collections. Content is saved as editor JSON and sanitised against an allowlist on save and again on render (no raw HTML). Images go to MongoDB GridFS (`media` bucket) via `POST /admin/media` (signed-in admins only, same-origin, rate-limited, real image bytes only, 4 MB max; the browser resizes to 2000 px WebP first) and are served from `/media/<key>/<name>` with immutable caching.
- **Website**: published posts (and scheduled ones once their time passes) appear at `/blog/<slug>`, in the blog list, on matching Technology topics, in related articles and in the sitemap, with full metadata (canonical, robots, OG/Twitter, JSON-LD). Drafts, private, trashed and future posts render the not-found page with `noindex` and none of their content. Previews (`/admin/preview/posts/<id>`) need an admin session. File-based articles in `src/data/articles.ts` are untouched.

Run `npm run db:setup` after deploying this version (validators for `posts`, `post_categories`, `media.files`; indexes are also created automatically on first connection). No new environment variables.

**WordPress import** (`npm run import:wordpress`): reads `wordpress_posts_migration_package.json` (not in git) and imports the published posts into `posts` (Gutenberg HTML → editor JSON through the same sanitizer, Rank Math → SEO fields, categories/tags, dates). Images are read from `./wp-uploads` (the old site's `wp-content/uploads` folder) and stored in GridFS as ≤2000px WebP. Dry run by default; `--apply` writes, `--allow-missing-images` imports without missing files, `--write-redirects` regenerates `src/data/wordpress-redirects.json` (301s from `/<slug>`, earlier slugs and `/?p=<id>` in `next.config.ts`). Re-runs never duplicate posts, never touch posts edited in the admin or unrelated posts, and reuse uploaded images.

## Before launch

- Fill in the `[bracketed]` placeholders in `src/data/legal.ts` and have the legal pages reviewed.
- Confirm the contact email and social URLs in `src/data/site.ts`.
- In **/admin/settings** add your business address, payment instructions and your Payoneer/Wise payment link (shown on every invoice).
- Review the monthly plans (`monthlyPlans`) and one-time packages in `src/data/services.ts` so they match exactly what you will deliver.
- Set `RESEND_API_KEY` + `EMAIL_FROM` (verified domain) so leads/messages are emailed to you and invoices can be emailed to clients.

## Lead capture, admin and affiliate setup

All public forms (quote, sponsor, contact, newsletter, tool submission) save to MongoDB, are rate-limited and bot-filtered, and email a notification when Resend is configured. See `.env.example` for every variable.

| Variable | Required | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB connection string for a user with `readWrite` on the app database. |
| `MONGODB_DB_NAME` | No | Database name (default `webaiautomation`). |
| `AUTH_SECRET` | Yes | 32+ random characters (`openssl rand -base64 48`). Signs admin sessions, keys IP hashes. |
| `ADMIN_EMAIL` | Recommended | Super admin login email (defaults to the site email). |
| `ADMIN_PASSWORD` | Yes | 12+ characters. Super admin password. Changing it signs out all sessions. |
| `ADMIN_NAME` | No | Super admin display name. |
| `APP_URL` | No | Base URL for links in emails and invoice links (default: canonical domain). |
| `NEXT_PUBLIC_BOOKING_URL` | No | Calendly/Cal.com link; shows "Book a free call" on `/services` (build time). |
| `RESEND_API_KEY`, `EMAIL_FROM` | Recommended | Email notifications via [Resend](https://resend.com). `EMAIL_FROM` must use a domain verified in Resend. |
| `LEADS_NOTIFY_EMAIL` | No | Notification recipient (defaults to the site email). Also the Reply-To of the auto-reply sent to each new lead. |
| `ANTHROPIC_API_KEY` | For AI chat | Claude API key for the AI assistants. Without it they run in basic (lead-capture) mode. |
| `AI_ASSISTANT_MODEL` | No | Model for the assistants (default `claude-opus-5-5`; e.g. `claude-haiku-5-5` costs far less per message). |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | No | Digits only, with country code. Read at **build** time; WhatsApp buttons are hidden while empty. |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | Multi-instance self-hosting only | Keeps Server Action IDs valid across instances. |

Without the database, the forms show a "temporarily unavailable — email us" message. Without `AUTH_SECRET`/`ADMIN_PASSWORD`, `/admin` stays locked. Without Resend, leads are still saved and the lead page shows "email not configured". Each new quote/sponsor lead also gets an automatic "we've received your request" email with its reference number (needs a verified Resend domain to reach people other than you).

**Deploy:** follow [docs/ORACLE-CLOUD-DEPLOYMENT.md](docs/ORACLE-CLOUD-DEPLOYMENT.md) (Oracle Cloud Ampere A1, Ubuntu 24.04, MongoDB 8, nginx, systemd, Certbot, backups). In short: install MongoDB with authentication → create the app user → set the variables in `.env.production.local` → `npm ci && npm run db:setup && npm run build` → start with systemd behind nginx → test a real inquiry and `/admin`.

**Rate limiting** keys on the client IP from `X-Real-IP` (falling back to `X-Forwarded-For`). The bundled nginx config overwrites both with the real peer address; keep that if you change the proxy, or visitors could spoof their IP. Counters live in MongoDB. If MongoDB is unreachable, the same limits are enforced from the app process's memory (logged once per outage); that fallback is per process, resets on restart and is not shared between multiple app instances. Other unexpected rate-limiter errors make admin sign-in refuse attempts rather than allow them.

## Tests

```bash
npm test
```

Runs Vitest against an isolated MongoDB: by default a throwaway `mongod` started by `mongodb-memory-server-core` (it downloads the MongoDB binary on first run, ~100 MB, cached in `~/.cache/mongodb-binaries`). To use your own server instead, set `MONGODB_TEST_URI=mongodb://127.0.0.1:27017`. Every test file creates and drops its own `waa_test_*` database. `MONGODB_URI` is ignored, so tests never touch real data. On Ubuntu derivatives (Pop!_OS, Mint…) the binary download may need a hint: `MONGOMS_DISTRO=ubuntu-24.04 npm test`.

**Affiliate links:** add an `affiliate` object to a tool in `src/data/tools.ts` only after joining that vendor's program:

```ts
affiliate: {
  url: "https://…",            // tracking URL issued by the program
  status: "active",            // "pending" / "paused" keep the button hidden
  program: "PartnerStack",     // optional, for your reference
  ctaLabel: "Try Zapier free", // optional
  trackingParams: { utm_source: "webaiautomation" }, // optional
},
```

The tool page then shows the affiliate button with a disclosure and `rel="sponsored"`; otherwise it links to the official site as before.

**Analytics:** built in and cookieless. Page views and conversion events (`services_page_view`, `consultation_click`, `inquiry_submit`, `whatsapp_click`, `affiliate_click`, `newsletter_signup`, `booking_click`) are sent to `POST /api/track` and stored as daily totals in MongoDB (`analytics_daily`); unique visitors use a daily-rotating hash that is deleted after 2 days. Bots and `/admin` are ignored. Events are also forwarded to GA4/GTM/Plausible if you add one later (update the privacy policy first).
