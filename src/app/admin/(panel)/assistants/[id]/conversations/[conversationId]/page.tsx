import { ArrowLeft, Mail, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { NoDatabaseNotice, Row } from "@/components/admin/admin-kit";
import { Card } from "@/components/admin/admin-ui";
import { Badge } from "@/components/shared/badge";
import { requireAdmin } from "@/lib/auth/session";
import { getAssistant, getConversation } from "@/lib/server/assistants";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { cn, formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Chat conversation" };

const emailStatus = {
  none: "—",
  pending: "Sending…",
  sending: "Sending…",
  sent: "Emailed",
  failed: "Failed (until your domain is verified in Resend, emails only reach your own address)",
  not_configured: "Not emailed: email isn't configured",
} as const;

export default async function ConversationPage({ params }: PageProps<"/admin/assistants/[id]/conversations/[conversationId]">) {
  await requireAdmin();
  if (!isDatabaseConfigured()) return <NoDatabaseNotice />;
  const { id, conversationId } = await params;
  const [assistant, conversation] = await Promise.all([getAssistant(id), getConversation(id, conversationId)]);
  if (!assistant || !conversation) notFound();
  const { lead } = conversation;

  return (
    <>
      <Link href={`/admin/assistants/${assistant.id}`} className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {assistant.name}
      </Link>
      <AdminPageHeader
        title={lead ? `Chat with ${lead.name}` : "Website chat"}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            Started {formatDateTime(conversation.createdAt)}
            {lead && <Badge tone="success">Lead</Badge>}
            <Badge tone={conversation.mode === "ai" ? "primary" : "neutral"}>{conversation.mode === "ai" ? "AI replies" : "Basic mode"}</Badge>
          </span>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card title={`${conversation.userMessages} visitor message${conversation.userMessages === 1 ? "" : "s"}`}>
          <ol className="flex flex-col gap-3 p-5">
            {conversation.messages.map((m, i) => (
              <li key={i} className={cn("max-w-[85%]", m.role === "user" ? "self-end text-right" : "self-start")}>
                <p
                  className={cn(
                    "whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-left text-sm",
                    m.role === "user" ? "rounded-br-md bg-primary text-white dark:text-primary-foreground" : "rounded-bl-md border border-border bg-surface-muted/60 text-foreground",
                  )}
                >
                  {m.text}
                </p>
                <p className="mt-1 text-[0.7rem] text-muted-foreground">
                  {m.role === "user" ? "Visitor" : "Assistant"} · <time dateTime={m.at}>{formatDateTime(m.at)}</time>
                </p>
              </li>
            ))}
          </ol>
        </Card>

        <div className="space-y-6">
          <Card title="Contact details">
            {lead ? (
              <dl className="space-y-4 p-5">
                <Row label="Name">{lead.name}</Row>
                <Row label="Phone">
                  {lead.phone ? (
                    <a href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" /> {lead.phone}
                    </a>
                  ) : (
                    "—"
                  )}
                </Row>
                <Row label="Email">
                  {lead.email ? (
                    <a href={`mailto:${lead.email}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                      <Mail className="h-3.5 w-3.5" aria-hidden="true" /> {lead.email}
                    </a>
                  ) : (
                    "—"
                  )}
                </Row>
                <Row label="What they need">
                  <span className="whitespace-pre-wrap font-normal">{lead.need || "—"}</span>
                </Row>
                <Row label="Captured">{formatDateTime(lead.capturedAt)}</Row>
                <Row label="Lead email">{emailStatus[conversation.leadNotificationStatus]}</Row>
              </dl>
            ) : (
              <p className="p-5 text-sm text-muted-foreground">The visitor didn&apos;t leave contact details in this chat.</p>
            )}
          </Card>
          <Card title="Where">
            <dl className="space-y-4 p-5">
              <Row label="Page">{conversation.pageUrl ? <span className="break-all">{conversation.pageUrl}</span> : "—"}</Row>
              <Row label="Website">{conversation.origin ?? "—"}</Row>
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}
