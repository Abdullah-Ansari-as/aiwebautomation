"use client";

import { Link2 } from "lucide-react";
import { createOnboardingLinkAction } from "@/lib/actions/onboarding";
import { cn } from "@/lib/utils";
import { Field, fieldClass } from "./admin-ui";
import { ActionFeedback, SubmitButton, useAdminAction } from "./controls";

/** "New onboarding link": for an existing client (pre-filled form) or just a business name. */
export function CreateOnboardingForm({ clients, defaultClientId = "" }: { clients: { id: string; name: string }[]; defaultClientId?: string }) {
  const { state, onSubmit, pending, errors } = useAdminAction(createOnboardingLinkAction);
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <Field label="Client" htmlFor="onboarding-clientId" error={errors.clientId} hint="The form is pre-filled with the client's name, website and email.">
        <select id="onboarding-clientId" name="clientId" defaultValue={defaultClientId} className={cn(fieldClass, "h-11")}>
          <option value="">No client yet (new deal)</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Business name" htmlFor="onboarding-businessName" error={errors.businessName} hint="Needed when no client is chosen.">
        <input id="onboarding-businessName" name="businessName" maxLength={80} placeholder="Mike's Plumbing" className={cn(fieldClass, "h-11")} />
      </Field>
      <ActionFeedback state={state} />
      <SubmitButton pending={pending} className="w-full">
        <Link2 className="h-4 w-4" aria-hidden="true" /> Create onboarding link
      </SubmitButton>
    </form>
  );
}
