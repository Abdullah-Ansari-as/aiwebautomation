"use client";

import { useRef, useState } from "react";
import { saveAssistantAction } from "@/lib/actions/assistants";
import { ASSISTANT_LIMITS, ASSISTANT_STATUSES, KNOWLEDGE_TEMPLATE, WIDGET_POSITIONS } from "@/lib/assistant-options";
import { cn } from "@/lib/utils";
import { fieldClass } from "./admin-ui";
import { ActionFeedback, SubmitButton, buttonStyles, useAdminAction } from "./controls";

export interface AssistantFormValues {
  clientId: string;
  name: string;
  status: string;
  greeting: string;
  knowledge: string;
  instructions: string;
  quickReplies: string;
  notifyEmail: string;
  allowedOrigins: string;
  accentColor: string;
  position: string;
  dailyMessageLimit: string;
}

function F({ label, name, error, hint, children, wide }: { label: string; name: string; error?: string; hint?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <label htmlFor={`assistant-${name}`} className="mb-1.5 block text-sm font-medium text-foreground">
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

export function AssistantForm({ assistantId, values, clients }: { assistantId: string | null; values: AssistantFormValues; clients: { id: string; name: string }[] }) {
  const { state, onSubmit, pending, errors } = useAdminAction(saveAssistantAction.bind(null, assistantId));
  const knowledgeRef = useRef<HTMLTextAreaElement>(null);
  const [knowledgeLength, setKnowledgeLength] = useState(values.knowledge.length);
  const [color, setColor] = useState(values.accentColor);

  const insertTemplate = () => {
    const box = knowledgeRef.current;
    if (!box) return;
    box.value = box.value.trim() ? `${box.value.trim()}\n\n${KNOWLEDGE_TEMPLATE}` : KNOWLEDGE_TEMPLATE;
    setKnowledgeLength(box.value.length);
    box.focus();
  };

  const input = (name: keyof AssistantFormValues, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input id={`assistant-${name}`} name={name} defaultValue={values[name]} aria-invalid={Boolean(errors[name])} className={cn(fieldClass, "h-11", errors[name] && "border-danger")} {...props} />
  );

  return (
    <form onSubmit={onSubmit} className="space-y-8" noValidate>
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Business</legend>
        <F label="Business name (shown in the chat)" name="name" error={errors.name}>
          {input("name", { required: true, maxLength: ASSISTANT_LIMITS.name, placeholder: "Mike's Plumbing" })}
        </F>
        <F label="Client" name="clientId" error={errors.clientId} hint="Leave on “My own website” for your own site or a demo.">
          <select id="assistant-clientId" name="clientId" defaultValue={values.clientId} className={cn(fieldClass, "h-11")}>
            <option value="">My own website / demo</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </F>
        <F
          label="Business information"
          name="knowledge"
          error={errors.knowledge}
          wide
          hint={
            <>
              Everything the assistant may tell visitors: services, prices, service area, hours, booking, FAQs. It answers <strong>only</strong> from this text. {knowledgeLength.toLocaleString("en-US")} / {ASSISTANT_LIMITS.knowledge.toLocaleString("en-US")} characters.
            </>
          }
        >
          <textarea
            ref={knowledgeRef}
            id="assistant-knowledge"
            name="knowledge"
            rows={14}
            defaultValue={values.knowledge}
            maxLength={ASSISTANT_LIMITS.knowledge}
            onChange={(e) => setKnowledgeLength(e.target.value.length)}
            aria-invalid={Boolean(errors.knowledge)}
            className={cn(fieldClass, "py-3 font-mono text-[0.8125rem] leading-relaxed")}
            placeholder={KNOWLEDGE_TEMPLATE}
          />
          <button type="button" onClick={insertTemplate} className={cn(buttonStyles.outline, "mt-2 h-8 px-3 text-xs")}>
            Insert a template to fill in
          </button>
        </F>
        <F label="Extra instructions (optional)" name="instructions" error={errors.instructions} wide hint="Tone and rules, e.g. “Always offer a free estimate. Mention our 24/7 emergency line for leaks.”">
          <textarea id="assistant-instructions" name="instructions" rows={3} defaultValue={values.instructions} maxLength={ASSISTANT_LIMITS.instructions} className={cn(fieldClass, "py-3")} />
        </F>
      </fieldset>

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Chat window</legend>
        <F label="Greeting" name="greeting" error={errors.greeting} wide>
          {input("greeting", { maxLength: ASSISTANT_LIMITS.greeting })}
        </F>
        <F label="Suggested questions" name="quickReplies" error={errors.quickReplies} wide hint={`One per line, up to ${ASSISTANT_LIMITS.quickReplies}. Shown as buttons before the visitor types.`}>
          <textarea id="assistant-quickReplies" name="quickReplies" rows={3} defaultValue={values.quickReplies} className={cn(fieldClass, "py-3")} />
        </F>
        <F label="Colour" name="accentColor" error={errors.accentColor}>
          <div className="flex gap-2">
            <input type="color" aria-label="Pick a colour" value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : "#6d4aff"} onChange={(e) => setColor(e.target.value)} className="h-11 w-14 shrink-0 cursor-pointer rounded-xl border border-border-strong bg-surface p-1" />
            <input id="assistant-accentColor" name="accentColor" value={color} onChange={(e) => setColor(e.target.value)} maxLength={7} className={cn(fieldClass, "h-11 font-mono", errors.accentColor && "border-danger")} />
          </div>
        </F>
        <F label="Position" name="position" error={errors.position}>
          <select id="assistant-position" name="position" defaultValue={values.position} className={cn(fieldClass, "h-11")}>
            {WIDGET_POSITIONS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </F>
      </fieldset>

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Leads & safety</legend>
        <F label="Send new leads to" name="notifyEmail" error={errors.notifyEmail} hint="The client's email. Empty = the client's billing email (or yours for your own site).">
          {input("notifyEmail", { type: "email", maxLength: 254, placeholder: "owner@mikesplumbing.com" })}
        </F>
        <F label="Messages per day (cost limit)" name="dailyMessageLimit" error={errors.dailyMessageLimit} hint="After this many visitor messages in a day, the assistant still collects contact details but stops using AI until tomorrow.">
          {input("dailyMessageLimit", { type: "number", min: ASSISTANT_LIMITS.dailyMin, max: ASSISTANT_LIMITS.dailyMax })}
        </F>
        <F
          label="Allowed websites"
          name="allowedOrigins"
          error={errors.allowedOrigins}
          wide
          hint="One per line, e.g. mikesplumbing.com (www. is included automatically). Only these sites can show the chat. Leave empty while testing."
        >
          <textarea id="assistant-allowedOrigins" name="allowedOrigins" rows={2} defaultValue={values.allowedOrigins} className={cn(fieldClass, "py-3 font-mono text-[0.8125rem]")} placeholder="mikesplumbing.com" />
        </F>
        <F label="Status" name="status" error={errors.status} hint="Paused hides the chat on the website immediately.">
          <select id="assistant-status" name="status" defaultValue={values.status} className={cn(fieldClass, "h-11")}>
            {ASSISTANT_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </F>
      </fieldset>

      <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
        <ActionFeedback state={state} />
        <SubmitButton pending={pending}>{assistantId ? "Save changes" : "Create assistant"}</SubmitButton>
      </div>
    </form>
  );
}
