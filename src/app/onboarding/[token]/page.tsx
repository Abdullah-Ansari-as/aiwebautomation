import { CircleCheck } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OnboardingForm } from "@/components/onboarding/onboarding-form";
import { PrivateShell } from "@/components/shared/private-shell";
import { submitOnboardingAction } from "@/lib/actions/onboarding";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { findPublicOnboarding } from "@/lib/server/onboarding";

export const metadata: Metadata = {
  title: "Set up your AI assistant",
  robots: { index: false, follow: false },
  // The URL contains the link's secret token: never send it to other sites.
  referrer: "no-referrer",
};

/** The client's private onboarding form, reached through the link the team sends after a deal. */
export const instant = false;

export default async function OnboardingPage({ params }: PageProps<"/onboarding/[token]">) {
  const { token } = await params;
  if (!isDatabaseConfigured()) notFound();
  const request = await findPublicOnboarding(token);
  if (!request) notFound();

  if (request.status === "submitted") {
    return (
      <PrivateShell>
        <div role="status" className="rounded-[var(--radius-card)] border border-success/30 bg-success/10 p-8 text-center sm:p-10">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success/15 text-success">
            <CircleCheck className="h-7 w-7" aria-hidden="true" />
          </span>
          <h1 className="mt-5 text-2xl font-semibold text-foreground">We&apos;ve received your details</h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
            Thanks{request.businessName ? `, ${request.businessName}` : ""}! Your AI assistant is being set up. To change anything, just reply to our email.
          </p>
        </div>
      </PrivateShell>
    );
  }

  return (
    <PrivateShell>
      <div className="mb-8">
        <p className="text-sm font-medium text-primary">Welcome aboard 👋</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Let&apos;s set up your AI assistant</h1>
        <p className="mt-3 max-w-2xl leading-relaxed text-muted-foreground">
          Your assistant answers website visitors 24/7 and sends you every lead. Tell us about your business below — it takes about 5 minutes. Your answers are only used to set up your assistant.
        </p>
      </div>
      <OnboardingForm action={submitOnboardingAction.bind(null, token)} prefill={request.prefill} />
    </PrivateShell>
  );
}
