"use client";

import { CircleAlert, CircleCheck, Loader2, Send } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import type { PublicFormState } from "@/lib/actions/types";
import { ONBOARDING_LIMITS, type OnboardingPrefill } from "@/lib/onboarding-options";
import { cn } from "@/lib/utils";

type FieldName = "businessName" | "website" | "contactName" | "phone" | "services" | "serviceArea" | "hours" | "faqs" | "leadEmail" | "brandColor" | "notes";

interface FieldConfig {
  name: FieldName;
  label: string;
  hint?: string;
  placeholder?: string;
  required?: boolean;
  type?: "text" | "email" | "tel" | "textarea";
  rows?: number;
  autoComplete?: string;
  half?: boolean;
}

const SECTIONS: { title: string; description: string; fields: FieldConfig[] }[] = [
  {
    title: "Your business",
    description: "The basics your assistant will introduce itself with.",
    fields: [
      { name: "businessName", label: "Business name", required: true, autoComplete: "organization", half: true },
      { name: "website", label: "Website", placeholder: "mikesplumbing.com", autoComplete: "url", half: true },
      { name: "contactName", label: "Your name", required: true, autoComplete: "name", half: true },
      { name: "phone", label: "Business phone", type: "tel", placeholder: "+1 555 123 4567", autoComplete: "tel", half: true, hint: "Shared with visitors who want to call." },
    ],
  },
  {
    title: "What you offer",
    description: "Write it the way you'd explain it to a new customer. Short lines are perfect.",
    fields: [
      {
        name: "services",
        label: "Services and prices",
        type: "textarea",
        rows: 6,
        required: true,
        placeholder: "Leak repair — from $120\nWater heater install — from $950\nDrain cleaning — $99 flat\nFree quotes for bigger jobs",
        hint: "One service per line. Add a starting price, or write “price on request”.",
      },
      { name: "serviceArea", label: "Service area", type: "textarea", rows: 2, required: true, placeholder: "Dallas, Plano, Irving and Richardson (Texas)" },
      { name: "hours", label: "Opening hours", type: "textarea", rows: 2, required: true, placeholder: "Mon–Fri 8am–6pm, Sat 9am–1pm. 24/7 emergency call-outs." },
      {
        name: "faqs",
        label: "Common questions",
        type: "textarea",
        rows: 6,
        placeholder: "Q: Do you charge for quotes?\nA: No, quotes are free.\n\nQ: Are you licensed and insured?\nA: Yes, fully licensed and insured.",
        hint: "The questions customers ask you most, with your answers.",
      },
    ],
  },
  {
    title: "Leads and look",
    description: "Where new enquiries go, and the colour of the chat button.",
    fields: [
      { name: "leadEmail", label: "Email for new leads", type: "email", required: true, autoComplete: "email", half: true, hint: "Every lead (name, phone/email, what they need) is emailed here." },
      { name: "brandColor", label: "Brand colour", half: true, hint: "Used for the chat button and header." },
      { name: "notes", label: "Anything else the assistant should know?", type: "textarea", rows: 4, placeholder: "e.g. We don't do gas work. Ask for the suburb before giving a price." },
    ],
  },
];

const ALL_FIELDS = SECTIONS.flatMap((s) => s.fields);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_LENGTH: Partial<Record<FieldName, number>> = { businessName: 2, contactName: 2, services: 10, serviceArea: 2, hours: 2 };
const MAX_LENGTH: Partial<Record<FieldName, number>> = ONBOARDING_LIMITS;

function validate(values: Record<FieldName, string>): Partial<Record<FieldName, string>> {
  const errors: Partial<Record<FieldName, string>> = {};
  for (const field of ALL_FIELDS) {
    const value = values[field.name].trim();
    if (field.required && !value) errors[field.name] = `${field.label} is required.`;
    else if (value && MIN_LENGTH[field.name] && value.length < MIN_LENGTH[field.name]!) errors[field.name] = `Please add a little more detail.`;
  }
  if (values.leadEmail.trim() && !EMAIL.test(values.leadEmail.trim())) errors.leadEmail = "Enter a valid email address.";
  return errors;
}

const inputBase =
  "w-full rounded-xl border bg-surface px-3.5 text-sm text-foreground outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/15 focus-visible:outline-none";

/** The client's onboarding form: validated here, then again on the server. */
export function OnboardingForm({ action, prefill }: { action: (previous: PublicFormState, formData: FormData) => Promise<PublicFormState>; prefill: OnboardingPrefill }) {
  const id = useId();
  const mountedAt = useRef(0);
  const [state, formAction, pending] = useActionState<PublicFormState, FormData>(action, { status: "idle" });
  const [values, setValues] = useState<Record<FieldName, string>>({
    businessName: prefill.businessName,
    website: prefill.website,
    contactName: prefill.contactName,
    phone: "",
    services: "",
    serviceArea: "",
    hours: "",
    faqs: "",
    leadEmail: prefill.email,
    brandColor: "#6d4aff",
    notes: "",
  });
  const [clientErrors, setClientErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});

  useEffect(() => {
    mountedAt.current = Date.now();
  }, []);

  useEffect(() => {
    if (state.status === "error" && state.fieldErrors) {
      const first = ALL_FIELDS.find((f) => state.fieldErrors?.[f.name]);
      if (first) document.getElementById(`${id}-${first.name}`)?.focus();
    } else if (state.status !== "idle") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to a new action result
  }, [state]);

  if (state.status === "success") {
    return (
      <div role="status" className="rounded-[var(--radius-card)] border border-success/30 bg-success/10 p-8 text-center sm:p-10">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success/15 text-success">
          <CircleCheck className="h-7 w-7" aria-hidden="true" />
        </span>
        <h2 className="mt-5 text-2xl font-semibold text-foreground">Thank you — we&apos;ve got everything!</h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
          We&apos;re setting up your AI assistant now. You&apos;ll get an email with your install code (one line to paste into your website) within one business day.
        </p>
      </div>
    );
  }

  const serverErrors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const errorFor = (name: FieldName) => clientErrors[name] || (touched[name] ? undefined : serverErrors[name]);
  const set = (name: FieldName, value: string) => {
    setValues((v) => ({ ...v, [name]: value }));
    setClientErrors((e) => ({ ...e, [name]: undefined }));
    setTouched((t) => ({ ...t, [name]: true }));
  };

  const submit = (formData: FormData) => {
    const found = validate(values);
    setClientErrors(found);
    const first = ALL_FIELDS.find((f) => found[f.name]);
    if (first) {
      document.getElementById(`${id}-${first.name}`)?.focus();
      return;
    }
    formData.set("startedAt", String(mountedAt.current || Date.now()));
    setTouched({});
    formAction(formData);
  };

  return (
    <form action={submit} noValidate className="relative space-y-8">
      {/* Honeypot: hidden from people and assistive tech. */}
      <div aria-hidden="true" className="absolute -left-[10000px] top-0 h-px w-px overflow-hidden">
        <label>
          Leave this field empty
          <input type="text" name="hp_extra_info" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      {state.status === "error" && (
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-foreground">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
          <span>{state.message}</span>
        </p>
      )}

      {SECTIONS.map((section, index) => (
        <fieldset key={section.title} className="rounded-[var(--radius-card)] border border-border bg-surface p-5 shadow-soft sm:p-7">
          <legend className="sr-only">{section.title}</legend>
          <div className="mb-5 flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary" aria-hidden="true">
              {index + 1}
            </span>
            <div>
              <h2 className="font-semibold text-foreground">{section.title}</h2>
              <p className="text-sm text-muted-foreground">{section.description}</p>
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            {section.fields.map((field) => {
              const fieldId = `${id}-${field.name}`;
              const error = errorFor(field.name);
              const describedBy = [error ? `${fieldId}-error` : "", field.hint ? `${fieldId}-hint` : ""].filter(Boolean).join(" ") || undefined;
              const common = {
                id: fieldId,
                name: field.name,
                value: values[field.name],
                maxLength: MAX_LENGTH[field.name],
                placeholder: field.placeholder,
                "aria-invalid": Boolean(error),
                "aria-describedby": describedBy,
                "aria-required": field.required,
              };
              return (
                <div key={field.name} className={field.half ? "" : "sm:col-span-2"}>
                  <label htmlFor={fieldId} className="mb-1.5 block text-sm font-medium text-foreground">
                    {field.label}
                    {field.required ? <span className="text-danger"> *</span> : <span className="font-normal text-muted-foreground"> (optional)</span>}
                  </label>
                  {field.name === "brandColor" ? (
                    <div className="flex items-center gap-3">
                      <input
                        type="color"
                        id={fieldId}
                        name="brandColor"
                        value={values.brandColor}
                        onChange={(e) => set("brandColor", e.target.value)}
                        aria-describedby={describedBy}
                        className="h-11 w-16 cursor-pointer rounded-xl border border-border-strong bg-surface p-1"
                      />
                      <code className="font-mono text-sm text-muted-foreground">{values.brandColor}</code>
                    </div>
                  ) : field.type === "textarea" ? (
                    <textarea
                      {...common}
                      rows={field.rows ?? 4}
                      onChange={(e) => set(field.name, e.target.value)}
                      className={cn(inputBase, "py-3 leading-relaxed", error ? "border-danger" : "border-border-strong")}
                    />
                  ) : (
                    <input
                      {...common}
                      type={field.type ?? "text"}
                      autoComplete={field.autoComplete}
                      onChange={(e) => set(field.name, e.target.value)}
                      className={cn(inputBase, "h-11", error ? "border-danger" : "border-border-strong")}
                    />
                  )}
                  {field.hint && !error && (
                    <p id={`${fieldId}-hint`} className="mt-1.5 text-xs text-muted-foreground">
                      {field.hint}
                    </p>
                  )}
                  {error && (
                    <p id={`${fieldId}-error`} role="alert" className="mt-1.5 text-sm text-danger">
                      {error}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}

      <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">You can send changes later by replying to our email.</p>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-7 text-sm font-medium text-white shadow-[0_8px_24px_-10px_rgb(109_74_255/0.7)] transition-colors hover:bg-primary-hover disabled:opacity-70 dark:text-primary-foreground"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
          {pending ? "Sending…" : "Send my details"}
        </button>
      </div>
    </form>
  );
}
