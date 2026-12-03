import { ArrowLeft, Bot, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { NoDatabaseNotice, Notice, OnboardingStatusBadge, Row, linkButton } from "@/components/admin/admin-kit";
import { Card } from "@/components/admin/admin-ui";
import { ActionButton, CopyButton } from "@/components/admin/controls";
import { Badge } from "@/components/shared/badge";
import { setAssistantStatusAction } from "@/lib/actions/assistants";
import { cancelOnboardingAction } from "@/lib/actions/onboarding";
import { hasRole } from "@/lib/auth/roles";
import { requireAdmin } from "@/lib/auth/session";
import { getAppUrl } from "@/lib/server/app-url";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { getOnboardingRequest, onboardingPath } from "@/lib/server/onboarding";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Onboarding" };

const emailLabel = { none: "—", pending: "Sending…", sending: "Sending…", sent: "Emailed to you", failed: "Email failed", not_configured: "Not emailed (email off)" } as const;

export default async function OnboardingDetailPage({ params }: PageProps<"/admin/onboarding/[id]">) {
  const session = await requireAdmin();
  if (!isDatabaseConfigured()) return <NoDatabaseNotice />;
  const { id } = await params;
  const request = await getOnboardingRequest(id);
  if (!request) notFound();
  const canWrite = hasRole(session.role, "admin");
  const link = `${getAppUrl()}${onboardingPath(request.token)}`;
  const title = request.answers?.businessName || request.prefill.businessName || "Onboarding";
  const a = request.answers;
  const message = `Hi ${request.prefill.contactName || "there"},

Welcome aboard! To set up your AI assistant, please fill in this short form about your business (about 5 minutes):

${link}

Once we have your answers, we'll send you a one-line install code for your website.`;

  return (
    <>
      <Link href="/admin/onboarding" className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All onboarding links
      </Link>
      <AdminPageHeader
        title={title}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            {request.clientId ? (
              <Link href={`/admin/clients/${request.clientId}`} className="text-primary hover:underline">
                {request.clientName ?? "Client"}
              </Link>
            ) : (
              "No client linked"
            )}
            <OnboardingStatusBadge status={request.status} />
          </span>
        }
        action={
          request.assistantId && (
            <Link href={`/admin/assistants/${request.assistantId}`} className={linkButton}>
              <Bot className="h-4 w-4" aria-hidden="true" /> Open assistant
            </Link>
          )
        }
      />

      {request.status === "submitted" && request.assistantId && request.assistantStatus === "paused" && (
        <Notice tone="success">
          The client sent their details and a <strong>paused</strong> assistant draft was created. Open it, check the knowledge and try the test chat, then activate it and send the install code.
        </Notice>
      )}
      {request.status === "submitted" && !request.assistantId && <Notice>The assistant created from this form was deleted.</Notice>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-6">
          {request.status === "open" && (
            <Card title="Send this link to the client">
              <div className="space-y-4 p-5 text-sm">
                <pre className="overflow-x-auto rounded-xl border border-border bg-surface-muted/60 p-3 font-mono text-xs text-foreground">
                  <code data-testid="onboarding-link">{link}</code>
                </pre>
                <div className="flex flex-wrap gap-2">
                  <CopyButton value={link} label="Copy link" />
                  <CopyButton value={message} label="Copy email text" />
                  <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm text-primary hover:underline">
                    <ExternalLink className="h-4 w-4" aria-hidden="true" /> Preview form
                  </a>
                </div>
                <pre className="whitespace-pre-wrap rounded-xl border border-border bg-surface-muted/60 p-3 font-sans text-xs leading-relaxed text-foreground">{message}</pre>
                <p className="text-muted-foreground">Anyone with this link can fill in the form once. When they submit, you get an email and a paused assistant appears in AI assistants.</p>
              </div>
            </Card>
          )}

          {a && (
            <Card title="Client's answers">
              <dl className="space-y-4 p-5">
                <Row label="Business name">{a.businessName}</Row>
                <Row label="Website">{a.website ?? "—"}</Row>
                <Row label="Contact">{a.contactName}</Row>
                <Row label="Phone">{a.phone ?? "—"}</Row>
                <Row label="Leads go to">{a.leadEmail}</Row>
                <Row label="Brand colour">
                  <span className="inline-flex items-center gap-2">
                    <span className="h-4 w-4 rounded border border-border" style={{ background: a.brandColor }} aria-hidden="true" /> <code className="font-mono text-xs">{a.brandColor}</code>
                  </span>
                </Row>
                <Row label="Services and prices">
                  <span className="whitespace-pre-wrap">{a.services}</span>
                </Row>
                <Row label="Service area">
                  <span className="whitespace-pre-wrap">{a.serviceArea}</span>
                </Row>
                <Row label="Opening hours">
                  <span className="whitespace-pre-wrap">{a.hours}</span>
                </Row>
                <Row label="Common questions">
                  <span className="whitespace-pre-wrap">{a.faqs || "—"}</span>
                </Row>
                <Row label="Other notes">
                  <span className="whitespace-pre-wrap">{a.notes || "—"}</span>
                </Row>
              </dl>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          {canWrite && request.assistantId && (
            <Card title="Assistant draft">
              <div className="space-y-3 p-5">
                <p className="flex items-center justify-between gap-2 text-sm text-foreground">
                  <span className="truncate font-medium">{request.assistantName}</span>
                  <Badge tone={request.assistantStatus === "active" ? "success" : "warning"}>{request.assistantStatus === "active" ? "Active" : "Paused"}</Badge>
                </p>
                {request.assistantStatus === "paused" && (
                  <ActionButton action={setAssistantStatusAction.bind(null, request.assistantId, "active")} variant="primary">
                    Activate assistant
                  </ActionButton>
                )}
                <Link href={`/admin/assistants/${request.assistantId}`} className="block text-center text-sm text-primary hover:underline">
                  Review, test and get the install code
                </Link>
              </div>
            </Card>
          )}

          <Card title="Details">
            <dl className="space-y-4 p-5">
              <Row label="Created">{formatDateTime(request.createdAt)}</Row>
              <Row label="Created by">{request.createdBy}</Row>
              <Row label="Submitted">{request.submittedAt ? formatDateTime(request.submittedAt) : "Not yet"}</Row>
              <Row label="Team email">{emailLabel[request.notificationStatus]}</Row>
            </dl>
          </Card>

          {canWrite && request.status === "open" && (
            <Card title="Cancel link">
              <div className="space-y-3 p-5">
                <p className="text-sm text-muted-foreground">The client will see “link no longer active”.</p>
                <ActionButton action={cancelOnboardingAction.bind(null, request.id)} variant="danger" confirm="Cancel this onboarding link? The client won't be able to open it any more.">
                  Cancel link
                </ActionButton>
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
