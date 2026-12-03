import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Icon } from "@/components/shared/icon";
import { availableProTools } from "@/data/pro-tools";
import { cn } from "@/lib/utils";
import { TopToolBadge } from "./top-tool-badge";

/**
 * Cross-sell banner shown under the free tools: points to the flagship Pro
 * Tool (the first available one).
 */
export function ProToolPromo({ className }: { className?: string }) {
  const tool = availableProTools[0];
  if (!tool?.href) return null;
  return (
    <aside
      aria-label="Pro Tools"
      className={cn("flex flex-col gap-5 rounded-[var(--radius-card)] border border-primary/25 bg-primary-soft/60 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-7", className)}
    >
      <div className="flex items-start gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-white dark:text-primary-foreground">
          <Icon name={tool.icon} className="h-5 w-5" />
        </span>
        <div>
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-primary">
            Pro Tool for businesses {tool.featured && <TopToolBadge size="sm" />}
          </p>
          <p className="mt-1 text-lg font-semibold text-foreground">{tool.name}</p>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">{tool.tagline}</p>
        </div>
      </div>
      <Link
        href={tool.href}
        className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-medium text-white transition-colors hover:bg-primary-hover dark:text-primary-foreground"
      >
        See how it works <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </aside>
  );
}
