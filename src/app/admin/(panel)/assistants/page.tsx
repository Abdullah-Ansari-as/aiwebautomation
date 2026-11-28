import { Bot, ChevronRight, Globe, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { EmptyBlock, NoDatabaseNotice, Notice, StatTile, linkButton } from "@/components/admin/admin-kit";
import { Badge } from "@/components/shared/badge";
import { hasRole } from "@/lib/auth/roles";
import { requireAdmin } from "@/lib/auth/session";
import { getAssistantModel, isAiConfigured } from "@/lib/server/ai-assistant";
import { listAssistants } from "@/lib/server/assistants";
import { isEmailConfigured } from "@/lib/server/email";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { getBusinessSettings } from "@/lib/server/settings";

export const metadata: Metadata = { title: "AI assistants" };

export default async function AssistantsPage() {
  const session = await requireAdmin();
  if (!isDatabaseConfigured()) return <NoDatabaseNotice />;
  const [assistants, settings] = await Promise.all([listAssistants(), getBusinessSettings()]);
  const canWrite = hasRole(session.role, "admin");
  const totals = assistants.reduce((t, a) => ({ chats: t.chats + a.month.conversations, leads: t.leads + a.month.leads }), { chats: 0, leads: 0 });
  const active = assistants.filter((a) => a.status === "active").length;

  return (
    <>
      <AdminPageHeader
        title="AI assistants"
        description="Chat assistants for your clients' websites: they answer visitors 24/7 and collect leads. This is what the AI Lead Response plan delivers."
        action={
          canWrite && (
            <Link href="/admin/assistants/new" className={linkButton}>
              <Plus className="h-4 w-4" aria-hidden="true" /> New assistant
            </Link>
          )
        }
      />

      {!isAiConfigured() && (
        <Notice>
          AI replies are off until <code className="font-mono">ANTHROPIC_API_KEY</code> is set on the server. Until then, assistants still work in <strong>basic mode</strong>: they greet visitors and collect their name and phone number or email.
        </Notice>
      )}
      {!isEmailConfigured() && <Notice>Email isn&apos;t configured (RESEND_API_KEY / EMAIL_FROM), so chat leads are saved here but not emailed.</Notice>}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatTile label="Active assistants" value={active} hint={`${assistants.length - active} paused`} />
        <StatTile label="Chats this month" value={totals.chats} hint={isAiConfigured() ? `AI model: ${getAssistantModel()}` : "Basic mode (no AI key)"} />
        <StatTile label="Leads captured this month" value={totals.leads} tone={totals.leads > 0 ? "success" : "default"} />
      </div>

      {assistants.length === 0 ? (
        <EmptyBlock
          title="No assistants yet"
          action={
            canWrite && (
              <Link href="/admin/assistants/new" className={linkButton}>
                <Bot className="h-4 w-4" aria-hidden="true" /> Create your first assistant
              </Link>
            )
          }
        >
          Start with one for your own website. It doubles as a live demo to show prospects. Then create one per client and send them the install code.
        </EmptyBlock>
      ) : (
        <ul className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-soft">
          {assistants.map((a) => (
            <li key={a.id} className="border-b border-border last:border-b-0">
              <Link href={`/admin/assistants/${a.id}`} className="group grid gap-3 px-5 py-4 transition-colors hover:bg-surface-muted/60 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_10rem_6rem_1rem] md:items-center">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 truncate font-medium text-foreground group-hover:text-primary">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: a.accentColor }} aria-hidden="true" />
                    {a.name}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">{a.clientName ?? "My own website / demo"}</p>
                </div>
                <div className="min-w-0 text-sm text-muted-foreground">
                  {a.allowedOrigins.length > 0 ? (
                    <span className="truncate">{a.allowedOrigins.map((o) => o.replace(/^https?:\/\//, "")).join(", ")}</span>
                  ) : (
                    <span className="text-warning">Any website (not locked)</span>
                  )}
                  {settings.siteAssistantId === a.publicId && (
                    <span className="mt-1 flex items-center gap-1 text-primary">
                      <Globe className="h-3.5 w-3.5" aria-hidden="true" /> On your website
                    </span>
                  )}
                </div>
                <p className="text-sm tabular-nums text-foreground">
                  {a.month.conversations} chats · <span className={a.month.leads > 0 ? "font-medium text-success" : ""}>{a.month.leads} leads</span>
                </p>
                <div>
                  <Badge tone={a.status === "active" ? "success" : "warning"}>{a.status === "active" ? "Active" : "Paused"}</Badge>
                </div>
                <ChevronRight className="hidden h-4 w-4 text-muted-foreground md:block" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
