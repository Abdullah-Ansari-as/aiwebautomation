import type { Metadata } from "next";
import { ContentCard } from "@/components/blog/article-card";
import { BlogTabs } from "@/components/blog/blog-tabs";
import { ContentExplorer } from "@/components/blog/content-explorer";
import { JsonLd } from "@/components/shared/json-ld";
import { PageHero } from "@/components/shared/page-hero";
import { articles, toArticleSummary } from "@/data/articles";
import { getArticleCategory } from "@/data/categories";
import { postPath } from "@/lib/post-options";
import { itemListSchema } from "@/lib/schema";
import { getCustomCategories, getPublishedPosts } from "@/lib/server/public-posts";
import { createMetadata } from "@/lib/seo";

export const metadata: Metadata = createMetadata({
  title: "Blog — AI Tools, Automation & Technology Articles",
  description:
    "In-depth articles on AI tools, workflow automation, productivity, machine learning, SaaS, cloud and business technology from the WebAIAutomation editorial team.",
  path: "/blog",
});

/** Categories offered as filters on the blog, in this order. */
const FILTER_CATEGORIES = ["how-to-guides", "ai-automation", "technology", "ai-tools"];

export default async function BlogPage() {
  // Articles from src/data plus posts published in the admin (Website → Posts), newest first.
  const [posts, customCategories] = await Promise.all([getPublishedPosts(), getCustomCategories()]);
  const categoryName = (slug: string | undefined) => (slug ? (getArticleCategory(slug as never)?.name ?? customCategories.find((c) => c.slug === slug)?.name ?? "Article") : "Article");

  type Entry = { slug: string; href: string; title: string; excerpt: string; cover: string; category: string; categories: string[]; publishedAt: string; sortKey: string; readingTime: number; tags: string[]; featured: boolean };
  const entries: Entry[] = [
    ...posts.map((p) => ({ slug: p.slug, href: postPath(p.slug), title: p.title, excerpt: p.excerpt, cover: p.cover, category: p.categories[0] ?? "", categories: p.categories, publishedAt: p.publishedAt, sortKey: p.publishedTimestamp, readingTime: p.readingTime, tags: p.tags, featured: p.isFeatured })),
    ...articles.map(toArticleSummary).map((a) => ({ slug: a.slug, href: `/blog/${a.slug}`, title: a.title, excerpt: a.excerpt, cover: a.cover, category: a.category as string, categories: [a.category as string], publishedAt: a.publishedAt, sortKey: a.publishedAt, readingTime: a.readingTime, tags: a.tags, featured: false })),
  ].sort((a, b) => b.sortKey.localeCompare(a.sortKey));

  // A post marked "Featured" in the admin takes the spotlight; otherwise the newest article, so the latest post always comes first.
  const featured = entries.find((e) => e.featured) ?? entries[0];
  const rest = entries.filter((e) => e !== featured);
  // Filter chips under "Latest articles": only these categories (every article is still listed under "All").
  const usedSlugs = new Set(entries.flatMap((e) => e.categories).filter(Boolean));
  const usedCategories = FILTER_CATEGORIES.filter((slug) => usedSlugs.has(slug)).map((slug) => ({ slug, name: categoryName(slug) }));

  return (
    <>
      <JsonLd data={itemListSchema("WebAIAutomation Blog", entries.map((e) => ({ name: e.title, href: e.href })))} />
      <PageHero
        eyebrow="The WebAIAutomation blog"
        title={
          <>
            Insights on <span className="text-gradient">AI, automation</span> and technology
          </>
        }
        description="Clear explanations, fair comparisons and practical advice — written to help you make better decisions about the tools you use."
        breadcrumbs={[{ name: "Blog", href: "/blog" }]}
      >
        <BlogTabs active="/blog" />
      </PageHero>
      <div className="container-site py-12">
        {!featured && <p className="rounded-[var(--radius-card)] border border-dashed border-border p-8 text-muted-foreground">New articles are on the way.</p>}
        {featured && (
          <section aria-labelledby="featured-article">
          <h2 id="featured-article" className="sr-only">
            Featured article
          </h2>
          <ContentCard
            layout="feature"
            priority
            headingLevel="h2"
            item={{
              href: featured.href,
              title: featured.title,
              excerpt: featured.excerpt,
              cover: featured.cover,
              categoryLabel: `Featured · ${categoryName(featured.category)}`,
              publishedAt: featured.publishedAt,
              readingTime: featured.readingTime,
            }}
          />
          </section>
        )}

        <section className="mt-16" aria-labelledby="latest-articles">
          <h2 id="latest-articles" className="mb-6 text-2xl font-semibold tracking-tight text-foreground">
            Latest articles
          </h2>
          <ContentExplorer
            noun="articles"
            searchLabel="Search articles"
            categories={usedCategories}
            items={rest.map((e) => ({
              href: e.href,
              title: e.title,
              excerpt: e.excerpt,
              cover: e.cover,
              categoryLabel: categoryName(e.category),
              categorySlug: e.category,
              categorySlugs: e.categories,
              publishedAt: e.publishedAt,
              readingTime: e.readingTime,
              searchText: e.tags.join(" "),
            }))}
          />
        </section>
      </div>
    </>
  );
}
