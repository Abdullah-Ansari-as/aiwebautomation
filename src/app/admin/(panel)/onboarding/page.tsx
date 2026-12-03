import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { EmptyBlock, NoDatabaseNotice, Notice, OnboardingStatusBadge, StatTile } from "@/components/admin/admin-kit";
import { Card } from "@/components/admin/admin-ui";
import { CreateOnboardingForm } from "@/components/admin/onboarding-forms";
import { Badge } from "@/components/shared/badge";
import { hasRole } from "@/lib/auth/roles";
import { requireAdmin } from "@/lib/auth/session";
import { listClients } from "@/lib/server/clients";
import { isEmailConfigured } from "@/lib/server/email";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { listOnboardingRequests } from "@/lib/server/onboarding";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Onboarding" };

export default async function OnboardingListPage() {
  const session = await requireAdmin();
  if (!isDatabaseConfigured()) return <NoDatabaseNotice />;
  const canWrite = hasRole(session.role, "admin");
  const [requests, clients] = await Promise.all([listOnboardingRequests(), canWrite ? listClients() : Promise.resolve([])]);
  const open = requests.filter((r) => r.status === "open").length;
  const toReview = requests.filter((r) => r.status === "submitted" && r.assistantStatus === "paused").length;

  return (
    <>
      <AdminPageHeader
        title="Client onboarding"
        description="After a deal, send the client a private form link. Their answers create a paused AI assistant: review it, switch it on, send the install code."
      />
      {!isEmailConfigured() && <Notice>Email isn&apos;t configured (RESEND_API_KEY / EMAIL_FROM), so you won&apos;t get an email when a client submits. Submissions still appear here.</Notice>}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatTile label="Waiting for client" value={open} hint="Links sent, not filled in yet" />
        <StatTile label="Ready to review" value={toReview} tone={toReview > 0 ? "success" : "default"} hint="Submitted, assistant still paused" />
        <StatTile label="All links" value={requests.length} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <section aria-labelledby="onboarding-links" className="min-w-0">
          <h2 id="onboarding-links" className="mb-3 font-semibold text-foreground">
            Onboarding links
          </h2>
          {requests.length === 0 ? (
            <EmptyBlock title="No onboarding links yet">Create one on the right and send it to your new client.</EmptyBlock>
          ) : (
            <ul className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-soft">
              {requests.map((r) => (
                <li key={r.id} className="border-b border-border last:border-b-0">
                  <Link href={`/admin/onboarding/${r.id}`} className="group grid gap-2 px-5 py-4 transition-colors hover:bg-surface-muted/60 md:grid-cols-[minmax(0,1fr)_10rem_9rem_1rem] md:items-center">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground group-hover:text-primary">{r.answers?.businessName || r.prefill.businessName || "Untitled"}</p>
                      <p className="truncate text-sm text-muted-foreground">{r.clientName ?? "No client linked"}</p>
                    </div>
                    <span className="flex flex-wrap gap-1.5">
                      <OnboardingStatusBadge status={r.status} />
                      {r.status === "submitted" && r.assistantStatus === "paused" && <Badge tone="warning">Review</Badge>}
                    </span>
                    <time dateTime={r.submittedAt ?? r.createdAt} className="text-xs text-muted-foreground">
                      {r.submittedAt ? `Sent in ${formatDateTime(r.submittedAt)}` : `Created ${formatDateTime(r.createdAt)}`}
                    </time>
                    <ChevronRight className="hidden h-4 w-4 text-muted-foreground md:block" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {canWrite && (
          <div>
            <Card title="New onboarding link">
              <div className="p-5">
                <CreateOnboardingForm clients={clients.filter((c) => c.status !== "cancelled").map((c) => ({ id: c.id, name: c.name }))} />
              </div>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
