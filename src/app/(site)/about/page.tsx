import { ArrowRight, BadgeCheck, Eye, Lightbulb, Megaphone, PenLine, Rocket, Scale, Mail } from "lucide-react";
import Link from "next/link";
import type { Metadata } from "next";
import { LinkButton } from "@/components/shared/button";
import { Counter } from "@/components/shared/counter";
import { PageHero } from "@/components/shared/page-hero";
import { Reveal, Stagger, StaggerItem } from "@/components/shared/reveal";
import { SectionHeader } from "@/components/shared/section-header";
import { articles } from "@/data/articles";
import { toolCategories } from "@/data/categories";
import { guides } from "@/data/guides";
import { getPublishedPosts } from "@/lib/server/public-posts";
import { siteConfig } from "@/data/site";
import { tools } from "@/data/tools";
import { utilities } from "@/data/utilities";
import { createMetadata } from "@/lib/seo";

export const metadata: Metadata = createMetadata({
  title: "About WebAIAutomation | AI Tools, Guides & Automation",
  absoluteTitle: true,
  description: "Discover WebAIAutomation: AI tools, practical automation guides, technology articles and publishing opportunities for contributors and brands.",
  path: "/about",
});

const offerings = [
  {
    title: "AI tools and resources",
    text: "Explore tools designed for writing, content creation, image and video generation, coding, productivity, marketing, customer support and business automation. Our aim is to explain what each tool does, who it may help, what it costs and where its limitations matter.",
    href: "/tools",
  },
  {
    title: "Free tools and practical utilities",
    text: "Our browser-based utilities help visitors complete everyday tasks more efficiently. Tool availability and features may change as the website develops, so check the relevant tool page for current functionality.",
    href: "/free-ai-tools",
  },
  {
    title: "Blog articles, tutorials and technology guides",
    text: "Our publication covers AI, workflow automation, SaaS, business technology and practical how-to topics. We aim to make complex subjects easier to understand through clear explanations, examples and actionable steps.",
    href: "/blog",
  },
  {
    title: "Automation solutions and services",
    text: "We also provide practical automation solutions, including workflow design, integrations, chatbots and AI-assisted business processes. Contact us to confirm current service availability and scope.",
    href: "/services",
  },
  {
    title: "A platform for contributors and brands",
    text: "We welcome relevant ideas from practitioners, founders, developers, marketers and technology companies. Contributors can pitch editorial articles, while brands can enquire about clearly labelled sponsored content and other advertising opportunities. All submissions are subject to editorial review.",
    href: "/write-for-us",
  },
];

const values = [
  { icon: Lightbulb, title: "Useful before promotional", text: "Content should solve a real reader problem rather than simply promote a product." },
  { icon: Eye, title: "Clear and transparent", text: "We distinguish editorial content from sponsored placements." },
  { icon: BadgeCheck, title: "Careful and current", text: "We aim to verify important product details and update content when material information changes." },
  { icon: Scale, title: "Reader-focused", text: "We explain limitations as well as benefits and avoid unsupported promises." },
];

const workWithUs = [
  { icon: PenLine, title: "Write for Us", text: "Read our guidelines and pitch an editorial article.", href: "/write-for-us" },
  { icon: Megaphone, title: "Advertise", text: "Review sponsored content and advertising opportunities.", href: "/advertise" },
  { icon: Rocket, title: "Suggest an AI tool", text: "Submit a product for our AI tools directory.", href: "/submit-tool" },
  { icon: Mail, title: "Contact us", text: "Get in touch about a relevant collaboration.", href: "/contact" },
];

export default async function AboutPage() {
  const postCount = (await getPublishedPosts()).length;
  const stats = [
    { label: "AI tools listed", value: tools.length },
    { label: "Tool categories", value: toolCategories.length },
    { label: "Articles & guides", value: articles.length + postCount + guides.length },
    { label: "Free utilities", value: utilities.length },
  ];

  return (
    <>
      <PageHero
        eyebrow="About us"
        title={
          <>
            Helping people work smarter with <span className="text-gradient">AI &amp; automation</span>
          </>
        }
        description={`${siteConfig.name} is an independent AI and automation resource built for people and businesses that want to understand technology and put it to practical use. The website brings together useful AI tools, accessible utilities, in-depth guides and industry insights in one place.`}
        breadcrumbs={[{ name: "About Us", href: "/about" }]}
      />

      <section className="container-site grid gap-12 py-20 lg:grid-cols-2" aria-labelledby="offerings-heading">
        <Reveal>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">What we offer</p>
          <h2 id="offerings-heading" className="mt-3 text-3xl font-semibold tracking-tight text-foreground text-balance">
            What you can find on {siteConfig.name}
          </h2>
          <div className="mt-6 space-y-6">
            {offerings.map((o) => (
              <div key={o.title}>
                <h3 className="font-semibold text-foreground">
                  <Link href={o.href} className="hover:text-primary">
                    {o.title}
                  </Link>
                </h3>
                <p className="mt-1.5 text-[1.0625rem] leading-relaxed text-muted-foreground">{o.text}</p>
              </div>
            ))}
          </div>
        </Reveal>
        <Reveal delay={0.08}>
          <dl className="grid grid-cols-2 gap-4 lg:sticky lg:top-28">
            {stats.map((s) => (
              <div key={s.label} className="rounded-[var(--radius-card)] border border-border bg-surface p-6 shadow-soft">
                <dt className="text-sm text-muted-foreground">{s.label}</dt>
                <dd className="mt-2 text-4xl font-semibold tracking-tight text-foreground">
                  <Counter value={s.value} />
                </dd>
              </div>
            ))}
          </dl>
        </Reveal>
      </section>

      <section className="border-y border-border/60 bg-surface-muted/40 py-20" aria-labelledby="values-heading">
        <div className="container-site">
          <SectionHeader align="center" eyebrow="What we stand for" title={<span id="values-heading">Our approach</span>} />
          <Stagger className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {values.map((v) => (
              <StaggerItem key={v.title}>
                <div className="h-full rounded-[var(--radius-card)] border border-border bg-surface p-6 shadow-soft">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <v.icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-5 font-semibold text-foreground">{v.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{v.text}</p>
                </div>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      </section>

      <section className="container-site py-20" aria-labelledby="work-heading">
        <SectionHeader
          eyebrow="Work with us"
          title={<span id="work-heading">Contribute, advertise or collaborate</span>}
          description="Explore our Write for Us guidelines, review advertising opportunities, suggest an AI tool or contact us about a relevant collaboration."
        />
        <Stagger className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {workWithUs.map((w) => (
            <StaggerItem key={w.href}>
              <Link href={w.href} className="group block h-full rounded-[var(--radius-card)] border border-border bg-surface p-6 transition-colors hover:border-primary/40">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
                  <w.icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-5 font-semibold text-foreground group-hover:text-primary">{w.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{w.text}</p>
              </Link>
            </StaggerItem>
          ))}
        </Stagger>
        <Reveal className="mt-14 flex flex-col items-start justify-between gap-6 rounded-[1.5rem] border border-border bg-surface p-8 shadow-soft sm:flex-row sm:items-center">
          <div>
            <h2 className="text-xl font-semibold text-foreground">Want to know more about our standards?</h2>
            <p className="mt-1 text-muted-foreground">
              Read how we research, write and correct our content, or email us at{" "}
              <a href={`mailto:${siteConfig.email}`} className="font-medium text-primary hover:underline">
                {siteConfig.email}
              </a>
              .
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <LinkButton href="/editorial-policy" variant="outline">
              Editorial policy
            </LinkButton>
            <LinkButton href="/contact">
              Contact us <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </LinkButton>
          </div>
        </Reveal>
      </section>
    </>
  );
}
