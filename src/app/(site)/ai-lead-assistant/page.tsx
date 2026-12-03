import { ArrowRight, BellRing, Check, Clock, FileSpreadsheet, LayoutDashboard, Moon, Palette, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LiveDemoButton } from "@/components/pro-tools/live-demo-button";
import { TopToolBadge } from "@/components/pro-tools/top-tool-badge";
import { Accordion } from "@/components/shared/accordion";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { JsonLd } from "@/components/shared/json-ld";
import { aiLeadAssistantStartHref, PRO_TOOL_MONTHLY_PRICE } from "@/data/pro-tools";
import { monthlyPlans } from "@/data/services";
import { siteConfig } from "@/data/site";
import { faqSchema } from "@/lib/schema";
import { absoluteUrl, createMetadata } from "@/lib/seo";

const PRICE = PRO_TOOL_MONTHLY_PRICE;
const fullPlan = monthlyPlans.find((p) => p.id === "ai-lead-response");

export const metadata: Metadata = createMetadata({
  title: `AI Lead Assistant — Answer Every Website Visitor 24/7 ($${PRICE}/month)`,
  description: `An AI chat assistant trained on your business. It answers website visitors in seconds, day and night, and sends you every lead. Set up for you, $${PRICE}/month, cancel any time.`,
  path: "/ai-lead-assistant",
});

const DEMO: { from: "visitor" | "assistant"; text: string }[] = [
  { from: "visitor", text: "Hi! Do you fix burst pipes on Sundays?" },
  { from: "assistant", text: "Yes, we offer 24/7 emergency call-outs across Dallas. Can I take your name and number so a plumber can call you right away?" },
  { from: "visitor", text: "Sarah, 214-555-0187" },
  { from: "assistant", text: "Thanks Sarah! The team will call you within minutes." },
];

const STEPS = [
  { title: "Tell us about your business", body: "Fill in a 5-minute form: your services, prices, service area, opening hours and the questions customers always ask." },
  { title: "We set it up for you", body: "We train the assistant on your details and match your brand colour. You paste one line on your website, or we install it for you." },
  { title: "Get leads around the clock", body: "It answers visitors instantly. When someone wants a quote or a callback, you get their name, number and the whole chat by email." },
];

const FEATURES = [
  { icon: Clock, title: "Replies in seconds", body: "Customers often choose the first business that answers. Now that's you." },
  { icon: Moon, title: "Works 24/7", body: "Evenings, weekends and holidays. No enquiry waits until Monday." },
  { icon: ShieldCheck, title: "Speaks only for your business", body: "It answers from the information you give it. No made-up prices or promises." },
  { icon: BellRing, title: "Leads in your inbox", body: "Name, phone or email, what they need and the full chat, sent the moment they share it." },
  { icon: LayoutDashboard, title: "Your own lead portal", body: "A private page with this month's numbers, every lead and every conversation. No login needed." },
  { icon: Palette, title: "Fits your website", body: "Your brand colour, on WordPress, Wix, Shopify, Squarespace or any custom site." },
];

const INCLUDED = [
  "AI assistant trained on your services, prices and FAQs",
  "Instant email for every new lead",
  "Private client portal with CSV download",
  "Your brand colour, works on any website",
  "Setup, hosting and updates included",
  "No long contract — cancel any time",
];

const FAQS = [
  { question: "Do I need any technical skills?", answer: "No. After the 5-minute form we set everything up. You paste one line of code on your website, or send us access and we install it for you." },
  { question: "Which websites does it work on?", answer: "Any website where you can add a line of code: WordPress, Wix, Shopify, Squarespace, Webflow and custom-coded sites." },
  { question: "What does the assistant know about my business?", answer: "Only what you tell us: your services, prices, service area, hours and FAQs. It doesn't invent prices or promises, and when it can't answer it takes the visitor's details so you can follow up." },
  { question: "How do I receive my leads?", answer: "Every lead is emailed to you the moment the visitor shares their details, with the full conversation. You also get a private portal link with all leads, transcripts and a CSV download." },
  { question: "Is there a setup fee or a contract?", answer: `No setup fee: it's $${PRICE} per month, setup included. There's no long-term contract and you can cancel any time.` },
  { question: "How quickly can it be live?", answer: "Usually within one business day after you send the form." },
];

function productSchema() {
  const url = absoluteUrl("/ai-lead-assistant");
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": `${url}#service`,
    name: "AI Lead Assistant",
    serviceType: "AI chat assistant for lead capture",
    description: "An AI chat assistant trained on your business that answers website visitors 24/7 and emails you every lead.",
    url,
    provider: { "@type": "Organization", name: siteConfig.name, url: siteConfig.url },
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "USD",
      price: PRICE,
      priceSpecification: { "@type": "UnitPriceSpecification", price: PRICE, priceCurrency: "USD", unitCode: "MON", referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: "MON" } },
    },
  };
}

function StartButton({ className = "", children = "Start now" }: { className?: string; children?: React.ReactNode }) {
  return (
    <Link
      href={aiLeadAssistantStartHref}
      data-track="consultation_click"
      data-track-location="ai-lead-assistant-page"
      className={`inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-6 text-[0.95rem] font-medium text-white transition-colors hover:bg-primary-hover dark:text-primary-foreground ${className}`}
    >
      {children} <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}

/** Product page of the flagship Pro Tool. */
export default function AiLeadAssistantPage() {
  return (
    <>
      <JsonLd data={productSchema()} />
      <JsonLd data={faqSchema(FAQS)} />

      {/* Hero */}
      <section className="border-b border-border/60">
        <div className="container-site grid gap-12 pb-16 pt-10 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-center">
          <div>
            <Breadcrumbs
              items={[
                { name: "Pro Tools", href: "/pro-tools" },
                { name: "AI Lead Assistant", href: "/ai-lead-assistant" },
              ]}
              className="mb-8"
            />
            <TopToolBadge />
            <h1 className="mt-4 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">Answer every website visitor in seconds, day and night</h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
              The AI Lead Assistant is a chat on your website, trained on your business. It answers questions instantly, collects the visitor&apos;s name and number, and sends you every lead.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <StartButton />
              <LiveDemoButton />
            </div>
            <p className="mt-5 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">${PRICE}/month</span> · setup included · cancel any time
            </p>
          </div>

          <figure className="rounded-[var(--radius-card)] border border-border bg-surface p-5 shadow-soft" aria-label="Example conversation">
            <div className="mb-4 flex items-center gap-2 border-b border-border pb-3">
              <span className="h-2.5 w-2.5 rounded-full bg-success" aria-hidden="true" />
              <span className="text-sm font-medium text-foreground">Mike&apos;s Plumbing</span>
              <span className="ml-auto text-xs text-muted-foreground">Online now</span>
            </div>
            <ol className="space-y-2.5">
              {DEMO.map((m, i) => (
                <li key={i} className={m.from === "visitor" ? "flex justify-end" : "flex justify-start"}>
                  <p
                    className={
                      m.from === "visitor"
                        ? "max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm text-white dark:text-primary-foreground"
                        : "max-w-[85%] rounded-2xl rounded-bl-md bg-surface-muted px-3.5 py-2 text-sm text-foreground"
                    }
                  >
                    {m.text}
                  </p>
                </li>
              ))}
            </ol>
            <figcaption className="mt-4 flex items-center gap-2 rounded-xl border border-success/30 bg-success/10 px-3 py-2 text-xs text-foreground">
              <BellRing className="h-3.5 w-3.5 text-success" aria-hidden="true" /> New lead emailed to the owner: Sarah, 214-555-0187
            </figcaption>
          </figure>
        </div>
      </section>

      <div className="container-site space-y-20 py-16">
        {/* How it works */}
        <section aria-labelledby="how-it-works-heading" id="how-it-works">
          <h2 id="how-it-works-heading" className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Live in three simple steps
          </h2>
          <ol className="mt-8 grid gap-5 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="rounded-[var(--radius-card)] border border-border bg-surface p-6">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary">{i + 1}</span>
                <h3 className="mt-4 font-semibold text-foreground">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Features */}
        <section aria-labelledby="features">
          <h2 id="features" className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Everything you need to never miss a lead
          </h2>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: FeatureIcon, title, body }) => (
              <div key={title} className="rounded-[var(--radius-card)] border border-border bg-surface p-6">
                <FeatureIcon className="h-5 w-5 text-primary" aria-hidden="true" />
                <h3 className="mt-3 font-semibold text-foreground">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Portal preview */}
        <section aria-labelledby="portal" className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div>
            <h2 id="portal" className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              See every lead in your own portal
            </h2>
            <p className="mt-4 leading-relaxed text-muted-foreground">
              Besides the instant emails, you get a private link to your lead portal. It shows this month&apos;s chats and leads, each lead&apos;s details, the full conversation and a CSV download for your spreadsheet or CRM.
            </p>
            <ul className="mt-5 space-y-2 text-sm text-foreground">
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-success" aria-hidden="true" /> Only your data, no login needed
              </li>
              <li className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-success" aria-hidden="true" /> Export all leads to CSV
              </li>
            </ul>
          </div>
          <div className="rounded-[var(--radius-card)] border border-border bg-surface p-5 shadow-soft" aria-label="Example of the lead portal">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Example · December</p>
            <div className="mt-3 grid grid-cols-3 gap-3">
              {[
                ["Chats", "86"],
                ["Leads", "23"],
                ["Messages", "412"],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-border p-3">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="mt-0.5 text-xl font-semibold tabular-nums text-foreground">{value}</p>
                </div>
              ))}
            </div>
            <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
              {[
                ["Sarah Lee", "Burst pipe in the kitchen", "2 min ago"],
                ["James Carter", "Quote for a new water heater", "1 h ago"],
                ["Priya Shah", "Blocked drain, available Saturday?", "Yesterday"],
              ].map(([name, need, when]) => (
                <li key={name} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground">{name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{need}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{when}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Pricing */}
        <section aria-labelledby="pricing-heading" id="pricing" className="mx-auto max-w-3xl">
          <div className="rounded-[var(--radius-card)] border border-primary/25 bg-surface p-6 shadow-soft sm:p-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="pricing-heading" className="text-2xl font-semibold tracking-tight text-foreground">
                One simple plan
              </h2>
              <TopToolBadge />
            </div>
            <p className="mt-4 flex items-baseline gap-1">
              <span className="text-5xl font-semibold tracking-tight text-foreground">${PRICE}</span>
              <span className="text-muted-foreground">/month</span>
            </p>
            <p className="mt-1 text-sm text-muted-foreground">Setup included · cancel any time</p>
            <ul className="mt-6 grid gap-2.5 sm:grid-cols-2">
              {INCLUDED.map((item) => (
                <li key={item} className="flex items-start gap-2 text-sm text-foreground">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" /> {item}
                </li>
              ))}
            </ul>
            <StartButton className="mt-8 w-full">Start with the AI Lead Assistant</StartButton>
            {fullPlan && (
              <p className="mt-4 text-center text-sm text-muted-foreground">
                Want CRM integration, review requests and monthly reports too? See the{" "}
                <Link href="/services#monthly-plans" className="font-medium text-primary hover:underline">
                  {fullPlan.name} plan
                </Link>
                .
              </p>
            )}
          </div>
        </section>

        {/* FAQ */}
        <section aria-labelledby="faq" className="mx-auto max-w-3xl">
          <h2 id="faq" className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Frequently asked questions
          </h2>
          <Accordion items={FAQS} className="mt-6" />
        </section>

        {/* Final call to action */}
        <section className="rounded-[var(--radius-card)] border border-border bg-surface-muted/50 p-8 text-center sm:p-12">
          <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Stop losing customers to slow replies</h2>
          <p className="mx-auto mt-3 max-w-xl text-muted-foreground">Tell us about your business today and your assistant can be answering visitors tomorrow.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <StartButton />
            <Link href="/pro-tools" className="inline-flex h-12 items-center justify-center rounded-xl border border-border-strong bg-surface px-6 text-[0.95rem] font-medium text-foreground transition-colors hover:border-primary/50">
              All Pro Tools
            </Link>
          </div>
        </section>
      </div>
    </>
  );
}
