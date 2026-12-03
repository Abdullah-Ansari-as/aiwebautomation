import { ArrowLeft, Mail, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrivateShell } from "@/components/shared/private-shell";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { findPortal, getPortalTranscript, portalPath } from "@/lib/server/portal";
import { cn, formatDateTime } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Chat transcript",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const instant = false;

/** Full transcript of one chat. Only chats of the portal's own assistant are found. */
export default async function PortalChatPage({ params }: PageProps<"/portal/[token]/chats/[id]">) {
  const { token, id } = await params;
  if (!isDatabaseConfigured()) notFound();
  const portal = await findPortal(token);
  if (!portal) notFound();
  const chat = await getPortalTranscript(portal.assistantId, id);
  if (!chat) notFound();

  return (
    <PrivateShell>
      <Link href={portalPath(token)} className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to {portal.name}
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">Chat from {formatDateTime(chat.startedAt)}</h1>

      {chat.lead && (
        <div className="mt-5 rounded-[var(--radius-card)] border border-success/30 bg-success/10 p-5">
          <p className="text-sm font-medium text-success">Lead captured · {formatDateTime(chat.lead.capturedAt)}</p>
          <p className="mt-1 text-lg font-semibold text-foreground">{chat.lead.name}</p>
          <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-foreground">
            {chat.lead.phone && (
              <a href={`tel:${chat.lead.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 hover:text-primary">
                <Phone className="h-3.5 w-3.5" aria-hidden="true" /> {chat.lead.phone}
              </a>
            )}
            {chat.lead.email && (
              <a href={`mailto:${chat.lead.email}`} className="inline-flex items-center gap-1 hover:text-primary">
                <Mail className="h-3.5 w-3.5" aria-hidden="true" /> {chat.lead.email}
              </a>
            )}
          </p>
          {chat.lead.need && <p className="mt-2 whitespace-pre-wrap text-sm text-foreground">{chat.lead.need}</p>}
        </div>
      )}

      <ol className="mt-6 space-y-3" aria-label="Messages">
        {chat.messages.map((m, i) => (
          <li key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
            <div className={cn("max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed", m.role === "user" ? "bg-primary text-white dark:text-primary-foreground" : "border border-border bg-surface text-foreground")}>
              <p className="mb-0.5 text-[11px] opacity-70">
                {m.role === "user" ? "Visitor" : "Assistant"} · {formatDateTime(m.at)}
              </p>
              <p className="whitespace-pre-wrap break-words">{m.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </PrivateShell>
  );
}
