"use client";

import { AnimatePresence, m } from "framer-motion";
import { ArrowRight, BellRing, Clock, Info, MessageCircle, MessagesSquare, Moon, ShieldCheck, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { aiAssistantNav } from "@/data/navigation";
import { cn } from "@/lib/utils";

/**
 * Promotion of the flagship "AI Lead Assistant" (AI Lead Response plan):
 * a highlighted header button that opens the quote form with the plan
 * preselected, an ⓘ button with the full explanation, and a card for the
 * mobile menu.
 */

const price = `$${aiAssistantNav.monthlyPrice}/month`;
const setup = `$${aiAssistantNav.setupFee} one-time setup`;

export function AiAssistantNavButton({ onInfo }: { onInfo: () => void }) {
  return (
    <div className="hidden items-center gap-1 sm:flex">
      <Link
        href={aiAssistantNav.requestHref}
        data-track="consultation_click"
        data-track-location="header-ai-assistant"
        className="group relative inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl bg-primary pl-3 pr-2 text-sm xl:gap-1.5 xl:px-2.5 font-semibold text-white shadow-[0_8px_24px_-10px_rgb(109_74_255/0.75)] transition-[background-color,transform] hover:-translate-y-px hover:bg-primary-hover dark:text-primary-foreground"
      >
        <Sparkles className="h-4 w-4 transition-transform duration-300 group-hover:rotate-12" aria-hidden="true" />
        <span>{aiAssistantNav.label}</span>
        {/* The page is at most 80rem wide, so next to the full desktop nav there is no room for the chip. */}
        <span className="rounded-md bg-white/20 px-1.5 py-0.5 text-[0.65rem] font-bold uppercase tracking-wider xl:hidden">New</span>
      </Link>
      <button
        type="button"
        onClick={onInfo}
        aria-label="What is the AI Lead Assistant? See how it works"
        title="How it works"
        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-primary/30 bg-primary-soft text-primary transition-colors hover:border-primary/60 hover:bg-primary/15"
      >
        <Info className="h-[1.1rem] w-[1.1rem]" aria-hidden="true" />
      </button>
    </div>
  );
}

/** Highlighted card at the top of the mobile menu. */
export function AiAssistantDrawerCard({ onNavigate, onInfo }: { onNavigate: () => void; onInfo: () => void }) {
  return (
    <div className="mb-4 rounded-2xl border border-primary/25 bg-primary-soft p-4">
      <p className="flex items-center gap-2 font-semibold text-foreground">
        <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
        {aiAssistantNav.label}
        <span className="rounded-md bg-primary px-1.5 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider text-white dark:text-primary-foreground">New</span>
      </p>
      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">Answer every customer in seconds, 24/7, and get each new lead straight to your inbox.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          href={aiAssistantNav.requestHref}
          onClick={onNavigate}
          data-track="consultation_click"
          data-track-location="mobile-nav-ai-assistant"
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-3 text-sm font-semibold text-white dark:text-primary-foreground"
        >
          Request yours <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <button
          type="button"
          onClick={onInfo}
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-primary/30 bg-surface px-3 text-sm font-medium text-primary"
        >
          <Info className="h-4 w-4" aria-hidden="true" /> How it works
        </button>
      </div>
    </div>
  );
}

const STEPS = [
  {
    title: "Tell us about your business",
    body: "Your services, prices, service area, opening hours and the questions customers always ask. A short form or a 15-minute call is all it takes.",
  },
  {
    title: "We set it up for you",
    body: "We train the assistant on your information and match it to your brand colours. Then you paste one line on your website, or we install it for you. Works with WordPress, Wix, Shopify, Squarespace and custom-coded sites.",
  },
  {
    title: "Get new leads around the clock",
    body: "It answers visitors instantly, day and night. When someone wants a quote or a callback, it takes their name and number and emails you the lead with the full conversation.",
  },
];

const BENEFITS = [
  { icon: Clock, title: "Replies in seconds", body: "Customers often go with the first business that answers. Now that's you." },
  { icon: Moon, title: "Works while you sleep", body: "Evenings, weekends and holidays. No enquiry left waiting until Monday." },
  { icon: ShieldCheck, title: "Speaks for your business", body: "It answers only from the information you give it. No made-up prices or promises." },
  { icon: BellRing, title: "Leads in your inbox", body: "Name, phone, what they need and the whole chat, sent the moment they share it." },
];

const DEMO: { from: "visitor" | "assistant"; text: string }[] = [
  { from: "visitor", text: "Hi! Do you fix burst pipes on Sundays?" },
  { from: "assistant", text: "Yes, we offer 24/7 emergency callouts across Dallas. Can I take your name and number so a plumber can call you right away?" },
  { from: "visitor", text: "Sarah, 214-555-0187" },
  { from: "assistant", text: "Thanks Sarah! The team will call you within minutes." },
];

export function AiAssistantInfoDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const close = () => onOpenChange(false);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
      // Keep keyboard focus inside the dialog.
      if (event.key === "Tab" && panelRef.current) {
        const focusables = panelRef.current.querySelectorAll<HTMLElement>("a[href], button");
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    const timer = window.setTimeout(() => panelRef.current?.querySelector<HTMLElement>("button")?.focus(), 40);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(timer);
      previousFocus?.focus?.();
    };
  }, [open, onOpenChange]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:px-4 sm:py-8">
          <m.div
            className="absolute inset-0 bg-[#050816]/60 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={close}
            aria-hidden="true"
          />
          <m.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="ai-assistant-title"
            className="relative flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-border bg-surface-elevated shadow-lift sm:max-h-[88vh] sm:rounded-3xl"
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-surface/80 text-muted-foreground backdrop-blur transition-colors hover:bg-surface-muted hover:text-foreground"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="overflow-y-auto overscroll-contain">
              {/* Pitch */}
              <div className="bg-gradient-to-br from-primary-soft via-surface-elevated to-surface-elevated px-6 pb-6 pt-7 sm:px-8 sm:pt-8">
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-primary">
                  <Sparkles className="h-4 w-4" aria-hidden="true" /> {aiAssistantNav.label}
                </p>
                <h2 id="ai-assistant-title" className="mt-3 max-w-lg text-balance text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  Never miss a customer again, even at 11pm
                </h2>
                <p className="mt-3 max-w-xl text-[0.95rem] leading-relaxed text-muted-foreground">
                  A friendly AI assistant on your website that answers questions instantly, takes the customer&apos;s name and number, and sends you the lead in seconds. Like a receptionist who never takes a day off.
                </p>

                {/* Example conversation */}
                <div className="mt-6 rounded-2xl border border-border bg-surface p-4 shadow-soft" aria-label="Example conversation">
                  <p className="mb-3 flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" /> Example: a plumber&apos;s website, Sunday 11:04 pm
                  </p>
                  <ol className="flex flex-col gap-2">
                    {DEMO.map((line, i) => (
                      <li
                        key={i}
                        className={cn(
                          "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed",
                          line.from === "visitor" ? "self-end rounded-br-md bg-primary text-white dark:text-primary-foreground" : "self-start rounded-bl-md border border-border bg-surface-muted text-foreground",
                        )}
                      >
                        <span className="sr-only">{line.from === "visitor" ? "Customer: " : "Assistant: "}</span>
                        {line.text}
                      </li>
                    ))}
                  </ol>
                  <p className="mt-3 flex items-center gap-2 rounded-xl bg-success/10 px-3 py-2 text-xs font-medium text-success">
                    <BellRing className="h-3.5 w-3.5" aria-hidden="true" /> New lead emailed to the business: Sarah, 214-555-0187, burst pipe
                  </p>
                </div>
              </div>

              {/* How it works */}
              <section aria-labelledby="ai-how" className="border-t border-border px-6 py-6 sm:px-8">
                <h3 id="ai-how" className="text-lg font-semibold text-foreground">
                  How it works
                </h3>
                <ol className="mt-4 grid gap-4">
                  {STEPS.map((step, i) => (
                    <li key={step.title} className="flex gap-3.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary" aria-hidden="true">
                        {i + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-medium text-foreground">{step.title}</span>
                        <span className="mt-0.5 block text-sm leading-relaxed text-muted-foreground">{step.body}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              </section>

              {/* Benefits */}
              <section aria-labelledby="ai-benefits" className="border-t border-border px-6 py-6 sm:px-8">
                <h3 id="ai-benefits" className="text-lg font-semibold text-foreground">
                  What you get
                </h3>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {BENEFITS.map(({ icon: BenefitIcon, title, body }) => (
                    <li key={title} className="flex gap-3 rounded-2xl border border-border bg-surface p-3.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                        <BenefitIcon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-foreground">{title}</span>
                        <span className="mt-0.5 block text-sm leading-relaxed text-muted-foreground">{body}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 flex items-start gap-2 text-sm text-muted-foreground">
                  <MessagesSquare className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  Great for plumbers, electricians, cleaners, dentists, clinics, salons, law firms and any business that gets enquiries online. You also get a monthly report showing chats and leads.
                </p>
              </section>
            </div>

            {/* Price + actions (always visible) */}
            <div className="flex flex-col gap-3 border-t border-border bg-surface px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
              <p className="text-sm text-muted-foreground">
                <span className="text-base font-semibold text-foreground">{price}</span> · {setup}
                <span className="block text-xs">Hosting, monitoring and improvements included.</span>
              </p>
              <div className="flex flex-col gap-2 sm:flex-row-reverse">
                <Link
                  href={aiAssistantNav.requestHref}
                  onClick={close}
                  data-track="consultation_click"
                  data-track-location="ai-assistant-dialog"
                  className="inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-5 text-sm font-semibold text-white shadow-[0_8px_24px_-10px_rgb(109_74_255/0.75)] transition-colors hover:bg-primary-hover dark:text-primary-foreground"
                >
                  Request my AI assistant <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link href={aiAssistantNav.plansHref} onClick={close} className="inline-flex h-11 items-center justify-center whitespace-nowrap rounded-xl border border-border px-4 text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary">
                  Compare plans
                </Link>
              </div>
            </div>
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );
}
