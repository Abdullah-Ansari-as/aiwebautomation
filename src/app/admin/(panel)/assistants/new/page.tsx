import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { NoDatabaseNotice } from "@/components/admin/admin-kit";
import { Card } from "@/components/admin/admin-ui";
import { AssistantForm } from "@/components/admin/assistant-form";
import { ASSISTANT_DEFAULTS, toOrigin } from "@/lib/assistant-options";
import { requireAdmin } from "@/lib/auth/session";
import { listClients } from "@/lib/server/clients";
import { isDatabaseConfigured } from "@/lib/server/mongodb";

export const metadata: Metadata = { title: "New AI assistant" };

export default async function NewAssistantPage({ searchParams }: PageProps<"/admin/assistants/new">) {
  await requireAdmin("admin");
  if (!isDatabaseConfigured()) return <NoDatabaseNotice />;
  const params = await searchParams;
  const clients = await listClients();
  const client = typeof params.client === "string" ? clients.find((c) => c.id === params.client) : undefined;
  const website = client?.website ? toOrigin(client.website) : null;

  return (
    <>
      <Link href={client ? `/admin/clients/${client.id}` : "/admin/assistants"} className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {client ? `Back to ${client.name}` : "All assistants"}
      </Link>
      <AdminPageHeader title={client ? `AI assistant for ${client.name}` : "New AI assistant"} description="Fill in the business information, then test it and send the install code to the client." />
      <Card>
        <div className="p-5 sm:p-6">
          <AssistantForm
            assistantId={null}
            clients={clients.filter((c) => c.status !== "cancelled").map((c) => ({ id: c.id, name: c.name }))}
            values={{
              clientId: client?.id ?? "",
              name: client?.name ?? "",
              status: "active",
              greeting: ASSISTANT_DEFAULTS.greeting,
              knowledge: "",
              instructions: "",
              quickReplies: ASSISTANT_DEFAULTS.quickReplies.join("\n"),
              notifyEmail: client?.email ?? "",
              allowedOrigins: website ? website.replace(/^https:\/\//, "") : "",
              accentColor: ASSISTANT_DEFAULTS.accentColor,
              position: ASSISTANT_DEFAULTS.position,
              dailyMessageLimit: String(ASSISTANT_DEFAULTS.dailyMessageLimit),
            }}
          />
        </div>
      </Card>
    </>
  );
}
