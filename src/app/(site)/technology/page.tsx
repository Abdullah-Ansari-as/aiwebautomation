import type { Metadata } from "next";
import { ContentCard } from "@/components/blog/article-card";
import { BlogTabs } from "@/components/blog/blog-tabs";
import { JsonLd } from "@/components/shared/json-ld";
import { PageHero } from "@/components/shared/page-hero";
import { Stagger, StaggerItem } from "@/components/shared/reveal";
import { getArticleCategory } from "@/data/categories";
import { postPath } from "@/lib/post-options";
import { itemListSchema } from "@/lib/schema";
import { createMetadata } from "@/lib/seo";
import { getCustomCategories, getPublishedPosts, isTechnologyPost } from "@/lib/server/public-posts";

export const metadata: Metadata = createMetadata({
  title: "Technology Insights — AI, Machine Learning, SaaS & Cloud",
  description:
    "Clear explainers on artificial intelligence, machine learning, SaaS, software development, cloud technology and business technology for professionals and teams.",
  path: "/technology",
});

/** The Technology tab: posts in the Technology category (Website → Posts), newest first. */
export default async function TechnologyPage() {
  const [posts, customCategories] = await Promise.all([getPublishedPosts(), getCustomCategories()]);
  const categoryName = (slug: string | undefined) => (slug ? (getArticleCategory(slug as never)?.name ?? customCategories.find((c) => c.slug === slug)?.name ?? "Technology") : "Technology");
  const items = posts.filter(isTechnologyPost).map((p) => ({
    href: postPath(p.slug),
    title: p.title,
    excerpt: p.excerpt,
    cover: p.cover,
    categoryLabel: categoryName(p.categories[0]),
    publishedAt: p.publishedAt,
    readingTime: p.readingTime,
  }));

  return (
    <>
      <JsonLd data={itemListSchema("Technology", items.map((i) => ({ name: i.title, href: i.href })))} />
      <PageHero
        eyebrow="Technology"
        title={
          <>
            Understand the <span className="text-gradient">technology</span> behind the tools
          </>
        }
        description="Explainers and analysis on AI, machine learning, SaaS, software development, cloud and business technology — written for professionals, not just engineers."
        breadcrumbs={[
          { name: "Blog", href: "/blog" },
          { name: "Technology", href: "/technology" },
        ]}
      >
        <BlogTabs active="/technology" />
      </PageHero>

      <div className="container-site py-12">
        <section aria-labelledby="technology-articles">
          <h2 id="technology-articles" className="mb-6 text-2xl font-semibold tracking-tight text-foreground">
            Latest technology articles
          </h2>
          {items.length > 0 ? (
            <Stagger className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {items.map((item, i) => (
                <StaggerItem key={item.href}>
                  <ContentCard item={item} priority={i < 3} />
                </StaggerItem>
              ))}
            </Stagger>
          ) : (
            <p className="rounded-[var(--radius-card)] border border-dashed border-border p-8 text-muted-foreground">New technology articles are on the way.</p>
          )}
        </section>
      </div>
    </>
  );
}
