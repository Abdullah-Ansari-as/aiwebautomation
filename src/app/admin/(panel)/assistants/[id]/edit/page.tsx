import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { NoDatabaseNotice } from "@/components/admin/admin-kit";
import { Card } from "@/components/admin/admin-ui";
import { AssistantForm } from "@/components/admin/assistant-form";
import { requireAdmin } from "@/lib/auth/session";
import { getAssistant } from "@/lib/server/assistants";
import { listClients } from "@/lib/server/clients";
import { isDatabaseConfigured } from "@/lib/server/mongodb";

export const metadata: Metadata = { title: "Edit AI assistant" };

export default async function EditAssistantPage({ params }: PageProps<"/admin/assistants/[id]/edit">) {
  await requireAdmin("admin");
  if (!isDatabaseConfigured()) return <NoDatabaseNotice />;
  const { id } = await params;
  const [assistant, clients] = await Promise.all([getAssistant(id), listClients()]);
  if (!assistant) notFound();

  return (
    <>
      <Link href={`/admin/assistants/${assistant.id}`} className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to {assistant.name}
      </Link>
      <AdminPageHeader title={`Edit ${assistant.name}`} description="Changes reach the website within about a minute. The install code stays the same." />
      <Card>
        <div className="p-5 sm:p-6">
          <AssistantForm
            assistantId={assistant.id}
            clients={clients.filter((c) => c.status !== "cancelled" || c.id === assistant.clientId).map((c) => ({ id: c.id, name: c.name }))}
            values={{
              clientId: assistant.clientId ?? "",
              name: assistant.name,
              status: assistant.status,
              greeting: assistant.greeting,
              knowledge: assistant.knowledge,
              instructions: assistant.instructions,
              quickReplies: assistant.quickReplies.join("\n"),
              notifyEmail: assistant.notifyEmail ?? "",
              allowedOrigins: assistant.allowedOrigins.map((o) => o.replace(/^https:\/\//, "")).join("\n"),
              accentColor: assistant.accentColor,
              position: assistant.position,
              dailyMessageLimit: String(assistant.dailyMessageLimit),
            }}
          />
        </div>
      </Card>
    </>
  );
}
