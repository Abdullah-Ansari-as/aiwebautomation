import Link from "next/link";
import { Icon } from "@/components/shared/icon";
import { articles } from "@/data/articles";
import { articleCategories } from "@/data/categories";
import { blogSections } from "@/data/navigation";
import { guides } from "@/data/guides";
import { getPublishedPosts } from "@/lib/server/public-posts";
import { cn } from "@/lib/utils";

const technologyTopics = new Set<string>(articleCategories.filter((c) => c.isTechnologyTopic).map((c) => c.slug));

/** Short labels so all three tabs fit on a phone screen. */
const shortLabels: Record<string, string> = { "/blog": "Articles", "/guides": "Guides", "/technology": "Technology" };

/**
 * Tabs that join All Articles, How-To Guides and Technology into one Blog
 * section. Each tab is a real page (good for search engines); the current
 * one is marked for screen readers with aria-current.
 */
export async function BlogTabs({ active }: { active: "/blog" | "/guides" | "/technology" }) {
  const posts = await getPublishedPosts();
  // How many items each section holds (file-based articles + published posts), shown on its tab.
  const counts: Record<string, number> = {
    "/blog": articles.length + posts.length,
    "/guides": guides.length,
    "/technology": articles.filter((a) => technologyTopics.has(a.category)).length + posts.filter((p) => p.categories.some((c) => technologyTopics.has(c))).length,
  };
  return (
    <nav aria-label="Blog sections" className="max-w-full overflow-x-auto pb-1">
      <ul className="flex w-full gap-1 rounded-2xl border border-border bg-surface/70 p-1 shadow-soft backdrop-blur sm:inline-flex sm:w-auto">
        {blogSections.map((section) => {
          const current = section.href === active;
          return (
            <li key={section.href} className="flex-1 sm:flex-none">
              <Link
                href={section.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 text-sm font-medium transition-colors sm:px-4",
                  current ? "bg-primary text-white shadow-[0_8px_20px_-10px_rgb(109_74_255/0.7)] dark:text-primary-foreground" : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                )}
              >
                {section.icon && <Icon name={section.icon} className="h-4 w-4 shrink-0 max-[380px]:hidden" />}
                <span className="sm:hidden">{shortLabels[section.href] ?? section.label}</span>
                <span className="hidden sm:inline">{section.label}</span>
                <span className={cn("hidden rounded-full px-2 py-0.5 text-xs tabular-nums sm:inline", current ? "bg-white/20" : "bg-surface-muted text-muted-foreground")}>{counts[section.href] ?? 0}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
