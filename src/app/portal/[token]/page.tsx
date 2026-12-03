import { ChevronRight, Download, Mail, MessageSquare, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/shared/badge";
import { PrivateShell } from "@/components/shared/private-shell";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { countPortalLeads, findPortal, getPortalMonthStats, listPortalChats, listPortalLeads, portalPath } from "@/lib/server/portal";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Your AI assistant",
  robots: { index: false, follow: false },
  // The URL contains the portal's secret token: never send it to other sites.
  referrer: "no-referrer",
};

/** Read-only client portal, reached through the private link the team shares. */
export const instant = false;

export default async function PortalPage({ params }: PageProps<"/portal/[token]">) {
  const { token } = await params;
  if (!isDatabaseConfigured()) notFound();
  const portal = await findPortal(token);
  if (!portal) notFound();

  const [month, leads, totalLeads, chats] = await Promise.all([
    getPortalMonthStats(portal.assistantId),
    listPortalLeads(portal.assistantId, 100),
    countPortalLeads(portal.assistantId),
    listPortalChats(portal.assistantId, 50),
  ]);
  const base = portalPath(token);
  const monthName = new Date(month.since).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <PrivateShell width="max-w-5xl">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-primary">Your AI assistant</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-foreground">{portal.name}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge tone={portal.status === "active" ? "success" : "warning"}>{portal.status === "active" ? "Live on your website" : "Paused"}</Badge>
            {portal.notifyEmail && <span>New leads are emailed to {portal.notifyEmail}</span>}
          </p>
        </div>
        {totalLeads > 0 && (
          <a
            href={`${base}/export`}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
          >
            <Download className="h-4 w-4" aria-hidden="true" /> Download leads (CSV)
          </a>
        )}
      </div>

      <section aria-labelledby="this-month" className="mb-10">
        <h2 id="this-month" className="mb-3 text-sm font-medium text-muted-foreground">
          {monthName}
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            { label: "Chats with visitors", value: month.conversations },
            { label: "Leads captured", value: month.leads },
            { label: "Visitor messages answered", value: month.visitorMessages },
          ].map((tile) => (
            <div key={tile.label} className="rounded-[var(--radius-card)] border border-border bg-surface p-5 shadow-soft">
              <p className="text-sm text-muted-foreground">{tile.label}</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums text-foreground" data-testid={`stat-${tile.label}`}>
                {tile.value.toLocaleString("en-US")}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="leads" className="mb-10">
        <h2 id="leads" className="mb-3 text-xl font-semibold text-foreground">
          Leads <span className="text-base font-normal text-muted-foreground">({totalLeads.toLocaleString("en-US")})</span>
        </h2>
        {leads.length === 0 ? (
          <p className="rounded-[var(--radius-card)] border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No leads yet. When a visitor leaves their name and phone or email, they appear here.
          </p>
        ) : (
          <ul className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-soft">
            {leads.map((lead) => (
              <li key={lead.conversationId} className="border-b border-border last:border-b-0">
                <Link href={`${base}/chats/${lead.conversationId}`} className="group grid gap-2 px-5 py-4 transition-colors hover:bg-surface-muted/60 md:grid-cols-[minmax(0,1fr)_11rem_1rem] md:items-center">
                  <div className="min-w-0">
                    <p className="font-medium text-foreground group-hover:text-primary">{lead.name}</p>
                    <p className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
                      {lead.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5" aria-hidden="true" /> {lead.phone}
                        </span>
                      )}
                      {lead.email && (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3.5 w-3.5" aria-hidden="true" /> {lead.email}
                        </span>
                      )}
                    </p>
                    {lead.need && <p className="mt-1 line-clamp-2 text-sm text-foreground">{lead.need}</p>}
                  </div>
                  <time dateTime={lead.capturedAt} className="text-xs text-muted-foreground">
                    {formatDateTime(lead.capturedAt)}
                  </time>
                  <ChevronRight className="hidden h-4 w-4 text-muted-foreground md:block" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {totalLeads > leads.length && <p className="mt-2 text-xs text-muted-foreground">Showing the latest {leads.length}. Download the CSV for all leads.</p>}
      </section>

      <section aria-labelledby="chats">
        <h2 id="chats" className="mb-3 text-xl font-semibold text-foreground">
          Recent chats
        </h2>
        {chats.length === 0 ? (
          <p className="rounded-[var(--radius-card)] border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No chats yet. Conversations with your website visitors will appear here.</p>
        ) : (
          <ul className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-soft">
            {chats.map((chat) => (
              <li key={chat.id} className="border-b border-border last:border-b-0">
                <Link href={`${base}/chats/${chat.id}`} className="group grid gap-2 px-5 py-3.5 transition-colors hover:bg-surface-muted/60 md:grid-cols-[minmax(0,1fr)_11rem_6rem_1rem] md:items-center">
                  <p className="flex min-w-0 items-center gap-2 text-sm text-foreground group-hover:text-primary">
                    <MessageSquare className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="truncate">“{chat.preview || "…"}”</span>
                  </p>
                  <time dateTime={chat.updatedAt} className="text-xs text-muted-foreground">
                    {formatDateTime(chat.updatedAt)}
                  </time>
                  <span>{chat.hasLead ? <Badge tone="success">Lead</Badge> : <span className="text-xs text-muted-foreground">{chat.userMessages} msg</span>}</span>
                  <ChevronRight className="hidden h-4 w-4 text-muted-foreground md:block" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </PrivateShell>
  );
}
