import { ArrowRight, Handshake, ShieldCheck, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ComingSoonCard, FeaturedProToolCard } from "@/components/pro-tools/pro-tool-card";
import { JsonLd } from "@/components/shared/json-ld";
import { PageHero } from "@/components/shared/page-hero";
import { availableProTools, comingSoonProTools, PRO_TOOL_MONTHLY_PRICE } from "@/data/pro-tools";
import { itemListSchema } from "@/lib/schema";
import { createMetadata } from "@/lib/seo";

export const metadata: Metadata = createMetadata({
  title: "Pro Tools — Done-for-You AI Tools for Small Businesses",
  description: `Paid AI tools we set up and run for your business, from $${PRO_TOOL_MONTHLY_PRICE}/month. Start with the AI Lead Assistant: it answers website visitors 24/7 and sends you every lead.`,
  path: "/pro-tools",
});

const PROMISES = [
  { icon: Wrench, title: "Set up for you", body: "We configure each tool with your business details. No technical work on your side." },
  { icon: ShieldCheck, title: "Your data stays yours", body: "Leads and conversations are private to your business, with a read-only portal only you can open." },
  { icon: Handshake, title: "Simple monthly plan", body: `$${PRO_TOOL_MONTHLY_PRICE}/month per tool, setup included. No long contracts — cancel any time.` },
];

/** Paid, done-for-you tools. The free browser tools live at /free-ai-tools. */
export default function ProToolsPage() {
  return (
    <>
      <JsonLd data={itemListSchema("Pro Tools", availableProTools.flatMap((t) => (t.href ? [{ name: t.name, href: t.href }] : [])))} />
      <PageHero
        eyebrow="Pro Tools"
        title="AI tools that bring in customers, set up for you"
        description={`Done-for-you tools for small businesses. Each one is configured with your details, hosted and maintained by us, from $${PRO_TOOL_MONTHLY_PRICE}/month.`}
        breadcrumbs={[{ name: "Pro Tools", href: "/pro-tools" }]}
      />

      <div className="container-site space-y-16 py-14">
        <section aria-labelledby="available-tools">
          <h2 id="available-tools" className="mb-6 text-2xl font-semibold tracking-tight text-foreground">
            Available now
          </h2>
          <div className="space-y-6">
            {availableProTools.map((tool) => (
              <FeaturedProToolCard key={tool.slug} tool={tool} />
            ))}
          </div>
        </section>

        {comingSoonProTools.length > 0 && (
          <section aria-labelledby="coming-soon">
            <div className="mb-6">
              <h2 id="coming-soon" className="text-2xl font-semibold tracking-tight text-foreground">
                Coming soon
              </h2>
              <p className="mt-1 text-muted-foreground">New Pro Tools we&apos;re building next. Request early access and we&apos;ll let you know first.</p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {comingSoonProTools.map((tool) => (
                <ComingSoonCard key={tool.slug} tool={tool} />
              ))}
            </div>
          </section>
        )}

        <section aria-labelledby="why-pro">
          <h2 id="why-pro" className="sr-only">
            Why Pro Tools
          </h2>
          <div className="grid gap-5 md:grid-cols-3">
            {PROMISES.map(({ icon: PromiseIcon, title, body }) => (
              <div key={title} className="rounded-[var(--radius-card)] border border-border bg-surface p-6">
                <PromiseIcon className="h-5 w-5 text-primary" aria-hidden="true" />
                <h3 className="mt-3 font-semibold text-foreground">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-border bg-surface-muted/50 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Looking for free tools?</h2>
            <p className="mt-1 text-sm text-muted-foreground">Word counter, prompt generator, email writer and more: free, no sign-up.</p>
          </div>
          <Link href="/free-ai-tools" className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-5 text-sm font-medium text-foreground transition-colors hover:border-primary/50">
            Browse free tools <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      </div>
    </>
  );
}
