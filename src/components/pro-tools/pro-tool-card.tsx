import { ArrowRight, Check, Clock } from "lucide-react";
import Link from "next/link";
import { Icon } from "@/components/shared/icon";
import { earlyAccessHref, type ProTool } from "@/data/pro-tools";
import { cn } from "@/lib/utils";
import { TopToolBadge } from "./top-tool-badge";

/** Large card for an available Pro Tool (the flagship gets the badge). */
export function FeaturedProToolCard({ tool, className }: { tool: ProTool; className?: string }) {
  return (
    <article className={cn("relative grid gap-8 rounded-[var(--radius-card)] border border-primary/25 bg-surface p-6 shadow-soft sm:p-8 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-center", className)}>
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-white dark:text-primary-foreground">
            <Icon name={tool.icon} className="h-5 w-5" />
          </span>
          {tool.featured && <TopToolBadge />}
        </div>
        <h3 className="mt-5 text-2xl font-semibold tracking-tight text-foreground">
          {tool.href ? (
            <Link href={tool.href} className="hover:text-primary">
              {tool.name}
            </Link>
          ) : (
            tool.name
          )}
        </h3>
        <p className="mt-2 max-w-xl leading-relaxed text-muted-foreground">{tool.tagline}</p>
        <ul className="mt-5 grid gap-2 sm:grid-cols-2">
          {tool.highlights.map((h) => (
            <li key={h} className="flex items-start gap-2 text-sm text-foreground">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" /> {h}
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-2xl border border-border bg-surface-muted/50 p-5">
        <p className="text-sm text-muted-foreground">Monthly plan</p>
        <p className="mt-1 flex items-baseline gap-1">
          <span className="text-4xl font-semibold tracking-tight text-foreground">${tool.monthlyPrice}</span>
          <span className="text-sm text-muted-foreground">/month</span>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">Setup included · cancel any time</p>
        {tool.href && (
          <Link
            href={tool.href}
            className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-hover dark:text-primary-foreground"
          >
            See how it works <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </div>
    </article>
  );
}

/** Preview card for a Pro Tool that isn't available yet. */
export function ComingSoonCard({ tool }: { tool: ProTool }) {
  return (
    <article className="flex h-full flex-col rounded-[var(--radius-card)] border border-border bg-surface p-6 shadow-soft">
      <div className="flex items-center justify-between gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-muted text-muted-foreground">
          <Icon name={tool.icon} className="h-5 w-5" />
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Coming soon
        </span>
      </div>
      <h3 className="mt-5 text-lg font-semibold tracking-tight text-foreground">{tool.name}</h3>
      <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">{tool.tagline}</p>
      <ul className="mt-4 space-y-1.5">
        {tool.highlights.map((h) => (
          <li key={h} className="flex items-start gap-2 text-sm text-muted-foreground">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/70" aria-hidden="true" /> {h}
          </li>
        ))}
      </ul>
      <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4">
        <span className="text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">${tool.monthlyPrice}</span>/month at launch
        </span>
        <Link href={earlyAccessHref} className="text-sm font-medium text-primary hover:underline">
          Request early access
        </Link>
      </div>
    </article>
  );
}
