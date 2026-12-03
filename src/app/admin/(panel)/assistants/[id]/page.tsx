import { ArrowLeft, ChevronRight, ExternalLink, Globe, Pencil, Phone, Mail } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { EmptyBlock, NoDatabaseNotice, Notice, Row, StatTile, linkButtonOutline } from "@/components/admin/admin-kit";
import { Card } from "@/components/admin/admin-ui";
import { TestChat } from "@/components/admin/assistant-tools";
import { ActionButton, CopyButton } from "@/components/admin/controls";
import { Badge } from "@/components/shared/badge";
import { deleteAssistantAction, setAssistantStatusAction, setSiteAssistantAction } from "@/lib/actions/assistants";
import { rotatePortalLinkAction } from "@/lib/actions/portal";
import { embedSnippet } from "@/lib/assistant-options";
import { hasRole } from "@/lib/auth/roles";
import { requireAdmin } from "@/lib/auth/session";
import { getAssistantModel, isAiConfigured } from "@/lib/server/ai-assistant";
import { getAppUrl } from "@/lib/server/app-url";
import { getAssistant, getAssistantStats, getTodayUsage, listConversations, startOfMonth, type ConversationSummary } from "@/lib/server/assistants";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { getPortalLink, portalPath } from "@/lib/server/portal";
import { getBusinessSettings } from "@/lib/server/settings";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "AI assistant" };

const leadEmailLabel: Record<ConversationSummary["leadNotificationStatus"], string> = {
  none: "—",
  pending: "Sending…",
  sending: "Sending…",
  sent: "Emailed",
  failed: "Email failed",
  not_configured: "Not emailed (email off)",
};

export default async function AssistantPage({ params }: PageProps<"/admin/assistants/[id]">) {
  const session = await requireAdmin();
  if (!isDatabaseConfigured()) return <NoDatabaseNotice />;
  const { id } = await params;
  const assistant = await getAssistant(id);
  if (!assistant) notFound();

  const monthStart = startOfMonth();
  const [month, today, leads, conversations, settings, portal] = await Promise.all([
    getAssistantStats(assistant.id, monthStart),
    getTodayUsage(assistant.id),
    listConversations(assistant.id, { leadsOnly: true, limit: 20 }),
    listConversations(assistant.id, { limit: 20 }),
    getBusinessSettings(),
    getPortalLink(assistant.id),
  ]);
  const canWrite = hasRole(session.role, "admin");
  const appUrl = getAppUrl();
  const snippet = embedSnippet(appUrl, assistant.publicId);
  const portalUrl = portal ? `${appUrl}${portalPath(portal.token)}` : null;
  const onSite = settings.siteAssistantId === assistant.publicId;
  const monthName = monthStart.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const leadsGoTo = assistant.notifyEmail ?? assistant.clientEmail ?? "your notification email";
  const report = `Hi! Here's your AI assistant summary for ${monthName}:

• Conversations with website visitors: ${month.conversations}
• Leads captured (name + phone/email): ${month.leads}
• Visitor messages answered: ${month.visitorMessages}

Your assistant answered visitors instantly, 24/7, including evenings and weekends. Each lead was emailed to ${leadsGoTo} as soon as it came in.`;

  return (
    <>
      <Link href="/admin/assistants" className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All assistants
      </Link>
      <AdminPageHeader
        title={assistant.name}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            {assistant.clientId ? (
              <Link href={`/admin/clients/${assistant.clientId}`} className="text-primary hover:underline">
                {assistant.clientName}
              </Link>
            ) : (
              "My own website / demo"
            )}
            <Badge tone={assistant.status === "active" ? "success" : "warning"}>{assistant.status === "active" ? "Active" : "Paused"}</Badge>
            <Badge tone={isAiConfigured() ? "primary" : "neutral"}>{isAiConfigured() ? "AI replies" : "Basic mode"}</Badge>
          </span>
        }
        action={
          canWrite && (
            <Link href={`/admin/assistants/${assistant.id}/edit`} className={linkButtonOutline}>
              <Pencil className="h-4 w-4" aria-hidden="true" /> Edit
            </Link>
          )
        }
      />

      {assistant.status === "paused" && (
        <Notice>
          <span className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>This assistant is paused, so the chat is hidden on the website. Check the details and try the test chat, then switch it on.</span>
            {canWrite && (
              <ActionButton action={setAssistantStatusAction.bind(null, assistant.id, "active")} variant="primary" className="shrink-0">
                Activate assistant
              </ActionButton>
            )}
          </span>
        </Notice>
      )}
      {assistant.allowedOrigins.length === 0 && (
        <Notice>
          This assistant isn&apos;t locked to a website yet, so anyone who copies the install code could use it. Once it&apos;s live, edit it and add the client&apos;s domain under <strong>Allowed websites</strong>.
        </Notice>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label={`Chats in ${monthName}`} value={month.conversations} />
        <StatTile label="Leads captured" value={month.leads} tone={month.leads > 0 ? "success" : "default"} hint="This month" />
        <StatTile label="Visitor messages" value={month.visitorMessages} hint="This month" />
        <StatTile label="Today" value={`${today} / ${assistant.dailyMessageLimit}`} hint="Messages vs daily limit" tone={today >= assistant.dailyMessageLimit ? "danger" : "default"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-6">
          <Card title="Try it yourself">
            <div className="space-y-3 p-5">
              <p className="text-sm text-muted-foreground">Opens the real chat window on this page (bottom corner), exactly as visitors will see it. Test chats are saved like real ones.</p>
              <TestChat publicId={assistant.publicId} />
            </div>
          </Card>

          <Card title="Install on the website">
            <div className="space-y-4 p-5 text-sm leading-relaxed text-muted-foreground">
              <p>
                Send this one line to the client (or paste it yourself) just before <code className="font-mono text-foreground">&lt;/body&gt;</code> on every page:
              </p>
              <pre className="overflow-x-auto rounded-xl border border-border bg-surface-muted/60 p-3 font-mono text-xs text-foreground">
                <code>{snippet}</code>
              </pre>
              <CopyButton value={snippet} label="Copy install code" />
              <ul className="list-disc space-y-1 pl-5">
                <li>
                  <strong className="text-foreground">WordPress:</strong> install the free “WPCode” plugin → Code Snippets → Header &amp; Footer → paste into <em>Footer</em>.
                </li>
                <li>
                  <strong className="text-foreground">Wix:</strong> Settings → Custom code → Add code → paste, choose <em>Body – end</em>, all pages.
                </li>
                <li>
                  <strong className="text-foreground">Shopify:</strong> Online Store → Themes → Edit code → <code className="font-mono">theme.liquid</code> → paste before <code className="font-mono">&lt;/body&gt;</code>.
                </li>
                <li>
                  <strong className="text-foreground">Squarespace:</strong> Settings → Advanced → Code injection → Footer.
                </li>
              </ul>
              <p>
                Tip: any button on their site with <code className="font-mono text-foreground">data-waa-chat-open</code> (e.g. “Chat with us”) opens the chat.
              </p>
            </div>
          </Card>

          <section aria-labelledby="chat-leads">
            <h2 id="chat-leads" className="mb-3 font-semibold text-foreground">
              Leads from chat
            </h2>
            {leads.length === 0 ? (
              <EmptyBlock title="No leads yet">When a visitor shares their name and phone or email, they appear here and are emailed to {leadsGoTo}.</EmptyBlock>
            ) : (
              <ul className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-soft">
                {leads.map((c) => (
                  <li key={c.id} className="border-b border-border last:border-b-0">
                    <Link href={`/admin/assistants/${assistant.id}/conversations/${c.id}`} className="group grid gap-2 px-5 py-4 transition-colors hover:bg-surface-muted/60 md:grid-cols-[minmax(0,1fr)_9rem_1rem] md:items-center">
                      <div className="min-w-0">
                        <p className="font-medium text-foreground group-hover:text-primary">{c.lead?.name}</p>
                        <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                          {c.lead?.phone && (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="h-3.5 w-3.5" aria-hidden="true" /> {c.lead.phone}
                            </span>
                          )}
                          {c.lead?.email && (
                            <span className="inline-flex items-center gap-1">
                              <Mail className="h-3.5 w-3.5" aria-hidden="true" /> {c.lead.email}
                            </span>
                          )}
                        </p>
                        {c.lead?.need && <p className="mt-1 line-clamp-2 text-sm text-foreground">{c.lead.need}</p>}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        <time dateTime={c.lead?.capturedAt}>{c.lead ? formatDateTime(c.lead.capturedAt) : ""}</time>
                        <p>{leadEmailLabel[c.leadNotificationStatus]}</p>
                      </div>
                      <ChevronRight className="hidden h-4 w-4 text-muted-foreground md:block" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="recent-chats">
            <h2 id="recent-chats" className="mb-3 font-semibold text-foreground">
              Recent conversations
            </h2>
            {conversations.length === 0 ? (
              <EmptyBlock title="No conversations yet">Open the test chat to try it, then install it on the website.</EmptyBlock>
            ) : (
              <ul className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-soft">
                {conversations.map((c) => (
                  <li key={c.id} className="border-b border-border last:border-b-0">
                    <Link href={`/admin/assistants/${assistant.id}/conversations/${c.id}`} className="group grid gap-2 px-5 py-3.5 transition-colors hover:bg-surface-muted/60 md:grid-cols-[minmax(0,1fr)_8rem_5rem_1rem] md:items-center">
                      <p className="truncate text-sm text-foreground group-hover:text-primary">“{c.preview || "…"}”</p>
                      <time dateTime={c.updatedAt} className="text-xs text-muted-foreground">
                        {formatDateTime(c.updatedAt)}
                      </time>
                      <span>{c.lead ? <Badge tone="success">Lead</Badge> : <span className="text-xs text-muted-foreground">{c.userMessages} msg</span>}</span>
                      <ChevronRight className="hidden h-4 w-4 text-muted-foreground md:block" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-6">
          <Card title="Monthly report for the client">
            <div className="space-y-3 p-5">
              <pre className="whitespace-pre-wrap rounded-xl border border-border bg-surface-muted/60 p-3 font-sans text-xs leading-relaxed text-foreground">{report}</pre>
              <CopyButton value={report} label="Copy report" />
              <p className="text-xs text-muted-foreground">Send it with the monthly invoice: it shows the client what they&apos;re paying for.</p>
            </div>
          </Card>

          <Card title="Client portal">
            <div className="space-y-3 p-5">
              <p className="text-sm text-muted-foreground">A private, read-only page for the client: this month&apos;s numbers, every lead, full chat transcripts and a CSV download. No login needed.</p>
              {portalUrl ? (
                <>
                  <pre className="overflow-x-auto rounded-xl border border-border bg-surface-muted/60 p-3 font-mono text-xs text-foreground">
                    <code data-testid="portal-link">{portalUrl}</code>
                  </pre>
                  <CopyButton value={portalUrl} label="Copy portal link" className="w-full" />
                  <a href={portalUrl} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1.5 text-sm text-primary hover:underline">
                    <ExternalLink className="h-4 w-4" aria-hidden="true" /> Open portal
                  </a>
                  {canWrite && (
                    <ActionButton action={rotatePortalLinkAction.bind(null, assistant.id)} confirm="Create a new portal link? The old link stops working immediately.">
                      New link (old one stops working)
                    </ActionButton>
                  )}
                </>
              ) : (
                canWrite && (
                  <ActionButton action={rotatePortalLinkAction.bind(null, assistant.id)} variant="primary">
                    Create portal link
                  </ActionButton>
                )
              )}
            </div>
          </Card>

          {canWrite && (
            <Card title="Your website">
              <div className="space-y-3 p-5">
                {onSite ? (
                  <>
                    <p className="flex items-center gap-2 text-sm text-foreground">
                      <Globe className="h-4 w-4 text-primary" aria-hidden="true" /> Showing on every page of your website.
                    </p>
                    <ActionButton action={setSiteAssistantAction.bind(null, "")}>Remove from my website</ActionButton>
                  </>
                ) : (
                  <>
                    <p className="text-sm text-muted-foreground">Show this assistant on your own website: it answers your visitors and works as a live demo for prospects.</p>
                    <ActionButton action={setSiteAssistantAction.bind(null, assistant.publicId)} variant="primary">
                      Show on my website
                    </ActionButton>
                  </>
                )}
              </div>
            </Card>
          )}

          <Card title="Details">
            <dl className="space-y-4 p-5">
              <Row label="Replies">{isAiConfigured() ? `AI (${getAssistantModel()})` : "Basic mode: collects contact details (set ANTHROPIC_API_KEY for AI)"}</Row>
              <Row label="Leads are emailed to">{leadsGoTo}</Row>
              <Row label="Allowed websites">{assistant.allowedOrigins.length ? assistant.allowedOrigins.join(", ") : "Any website"}</Row>
              <Row label="Public id">
                <code className="font-mono text-xs">{assistant.publicId}</code>
              </Row>
              <Row label="Created">{formatDateTime(assistant.createdAt)}</Row>
            </dl>
          </Card>

          {canWrite && (
            <Card title="Danger zone">
              <div className="p-5">
                <ActionButton action={deleteAssistantAction.bind(null, assistant.id)} variant="danger" confirm={`Delete ${assistant.name}? The chat disappears from their website and all conversations are deleted.`}>
                  Delete assistant
                </ActionButton>
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
