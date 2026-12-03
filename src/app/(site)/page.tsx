import type { Metadata } from "next";
import { AutomationInsightsSection } from "@/components/home/automation-insights-section";
import { CategoriesSection } from "@/components/home/categories-section";
import { FeaturedToolsSection } from "@/components/home/featured-tools-section";
import { Hero } from "@/components/home/hero";
import { LatestArticlesSection } from "@/components/home/latest-articles-section";
import { ProToolsSection } from "@/components/home/pro-tools-section";
import { ServicesSection } from "@/components/home/services-section";
import { UtilitiesSection } from "@/components/home/utilities-section";
import { WhySection } from "@/components/home/why-section";
import { Newsletter } from "@/components/shared/newsletter";
import { articles } from "@/data/articles";
import { workflowExamples } from "@/data/automation";
import { getArticleCategory, toolCategories } from "@/data/categories";
import { guides } from "@/data/guides";
import { monthlyPlans, pricingPackages, services } from "@/data/services";
import { siteConfig } from "@/data/site";
import { tools } from "@/data/tools";
import { utilities } from "@/data/utilities";
import { postPath } from "@/lib/post-options";
import { getCustomCategories, getPublishedPosts } from "@/lib/server/public-posts";
import { createMetadata } from "@/lib/seo";
import { countToolsInCategory, getFeaturedTools } from "@/lib/tools";
import { readingTimeFromSections } from "@/lib/utils";

export const metadata: Metadata = createMetadata({
  title: `${siteConfig.name} — Discover AI Tools, Automation & Technology Guides`,
  description: siteConfig.description,
  path: "/",
  absoluteTitle: true,
});

export default async function HomePage() {
  // "Latest articles": the newest real posts (Website → Posts), never the built-in demo articles.
  const [posts, customCategories] = await Promise.all([getPublishedPosts(), getCustomCategories()]);
  const latest = posts.slice(0, 3);
  const categoryName = (slug: string | undefined) => (slug ? (getArticleCategory(slug as never)?.name ?? customCategories.find((c) => c.slug === slug)?.name ?? "Article") : "Article");
  const automationGuides = guides
    .filter((g) => g.category === "automation-workflows" || g.slug === "how-to-self-host-n8n-with-docker")
    .slice(0, 4)
    .map((g) => ({
      title: g.title,
      href: `/guides/${g.slug}`,
      meta: `${g.difficulty} · ${readingTimeFromSections(g.intro, g.sections)} min read`,
    }));

  return (
    <>
      <Hero
        stats={[
          { label: "AI tools reviewed", value: tools.length },
          { label: "Categories", value: toolCategories.length },
          { label: "Free utilities", value: utilities.length },
          { label: "Guides & articles", value: guides.length + articles.length + posts.length },
        ]}
      />
      <CategoriesSection categories={toolCategories.map((c) => ({ ...c, count: countToolsInCategory(c.slug) }))} />
      <FeaturedToolsSection tools={getFeaturedTools().slice(0, 8)} />
      <ProToolsSection />
      <UtilitiesSection utilities={utilities.slice(0, 6)} />
      <WhySection />
      <ServicesSection services={services} fromPrice={Math.min(...pricingPackages.map((p) => p.fromPrice))} monthlyFrom={Math.min(...monthlyPlans.map((p) => p.monthlyPrice))} />
      {latest.length > 0 && (
        <LatestArticlesSection
          items={latest.map((p) => ({
            href: postPath(p.slug),
            title: p.title,
            excerpt: p.excerpt,
            cover: p.cover,
            categoryLabel: categoryName(p.categories[0]),
            publishedAt: p.publishedAt,
            readingTime: p.readingTime,
          }))}
        />
      )}
      <AutomationInsightsSection workflows={workflowExamples.slice(0, 3)} guides={automationGuides} />
      <Newsletter />
    </>
  );
}
