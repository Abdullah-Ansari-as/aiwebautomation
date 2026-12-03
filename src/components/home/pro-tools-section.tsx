import { ArrowRight, Clock } from "lucide-react";
import { FeaturedProToolCard } from "@/components/pro-tools/pro-tool-card";
import { LinkButton } from "@/components/shared/button";
import { Icon } from "@/components/shared/icon";
import { SectionHeader } from "@/components/shared/section-header";
import { availableProTools, comingSoonProTools, PRO_TOOL_MONTHLY_PRICE } from "@/data/pro-tools";

/** Home: the paid Pro Tools (flagship card + what's coming next). */
export function ProToolsSection() {
  const flagship = availableProTools[0];
  if (!flagship) return null;
  return (
    <section className="container-site py-20 sm:py-24" aria-labelledby="pro-tools-heading">
      <SectionHeader
        eyebrow="Pro Tools"
        title={<span id="pro-tools-heading">AI tools that bring in customers</span>}
        description={`Done-for-you tools we set up and run for your business, from $${PRO_TOOL_MONTHLY_PRICE}/month.`}
        action={
          <LinkButton href="/pro-tools" variant="outline" size="sm">
            All Pro Tools <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </LinkButton>
        }
      />
      <FeaturedProToolCard tool={flagship} />
      {comingSoonProTools.length > 0 && (
        <ul className="mt-5 grid gap-3 sm:grid-cols-3" aria-label="Coming soon">
          {comingSoonProTools.map((tool) => (
            <li key={tool.slug} className="flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-muted-foreground">
                <Icon name={tool.icon} className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-foreground">{tool.name}</span>
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock className="h-3 w-3" aria-hidden="true" /> Coming soon
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
