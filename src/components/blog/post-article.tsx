import { ExternalLink } from "lucide-react";
import Image from "next/image";
import { JsonLd } from "@/components/shared/json-ld";
import { articleCover, articles, getReadingTime } from "@/data/articles";
import { getArticleCategory } from "@/data/categories";
import { postJsonLd } from "@/lib/post-metadata";
import { postPath } from "@/lib/post-options";
import type { PostImage } from "@/lib/server/posts";
import { getCustomCategories, getPublishedPosts, type PublicPost } from "@/lib/server/public-posts";
import type { ContentCardData } from "./article-card";
import { ArticleLayout } from "./article-layout";
import { PostBody, postTableOfContents } from "./post-body";

/** YouTube / Vimeo page link → privacy-friendly embed URL (anything else isn't embedded). */
function embedUrl(link: string | null): string | null {
  if (!link) return null;
  try {
    const url = new URL(link);
    const host = url.hostname.replace(/^www\./, "");
    if (host === "youtu.be") return `https://www.youtube-nocookie.com/embed/${url.pathname.slice(1).split("/")[0]}`;
    if (host === "youtube.com" || host === "m.youtube.com") {
      const id = url.searchParams.get("v") ?? url.pathname.match(/^\/(?:shorts|embed)\/([\w-]+)/)?.[1];
      return id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (host === "vimeo.com") {
      const id = url.pathname.match(/^\/(\d+)/)?.[1];
      return id ? `https://player.vimeo.com/video/${id}` : null;
    }
  } catch {
    return null;
  }
  return null;
}

function Gallery({ images, title }: { images: PostImage[]; title: string }) {
  if (images.length === 0) return null;
  return (
    <section aria-label="Gallery" className="my-8">
      <ul className="grid gap-4 sm:grid-cols-2">
        {images.map((image, i) => (
          <li key={image.url + i}>
            <figure>
              <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-border bg-surface-muted">
                <Image src={image.url} alt={image.alt || `${title}, image ${i + 1}`} fill sizes="(min-width: 768px) 384px, 100vw" className="object-cover" />
              </div>
              {image.caption && <figcaption className="mt-2 text-center text-sm text-muted-foreground">{image.caption}</figcaption>}
            </figure>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface RelatedCandidate extends ContentCardData {
  slug: string;
  categories: string[];
  tags: string[];
}

/** Full article page for an admin-written post (public page and admin preview share it). */
export async function PostArticle({ post, preview = false }: { post: PublicPost; preview?: boolean }) {
  const [published, custom] = await Promise.all([getPublishedPosts(), getCustomCategories()]);
  const categoryName = (slug: string | undefined) => (slug ? (getArticleCategory(slug as never)?.name ?? custom.find((c) => c.slug === slug)?.name ?? null) : null);
  const path = postPath(post.slug);

  // Related: the ones chosen in the editor first, then articles sharing categories/tags.
  const pool: RelatedCandidate[] = [
    ...published
      .filter((p) => p.slug !== post.slug)
      .map((p) => ({ slug: p.slug, href: postPath(p.slug), title: p.title, excerpt: p.excerpt, cover: p.cover, categoryLabel: categoryName(p.categories[0]) ?? "Article", publishedAt: p.publishedAt, readingTime: p.readingTime, categories: p.categories, tags: p.tags })),
    ...articles.map((a) => ({ slug: a.slug, href: `/blog/${a.slug}`, title: a.title, excerpt: a.excerpt, cover: articleCover(a.slug), categoryLabel: getArticleCategory(a.category)?.name ?? "Article", publishedAt: a.publishedAt, readingTime: getReadingTime(a), categories: [a.category], tags: a.tags })),
  ];
  const chosen = post.relatedSlugs.map((s) => pool.find((p) => p.slug === s)).filter((p): p is RelatedCandidate => Boolean(p));
  const scored = pool
    .filter((p) => !chosen.includes(p))
    .map((p) => ({ p, score: p.tags.filter((t) => post.tags.includes(t)).length + 2 * p.categories.filter((c) => post.categories.includes(c)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.p.publishedAt.localeCompare(a.p.publishedAt));
  const related = [...chosen, ...scored.map((x) => x.p)].slice(0, 3).map(({ href, title, excerpt, cover, categoryLabel, publishedAt, readingTime }) => ({ href, title, excerpt, cover, categoryLabel, publishedAt, readingTime }));

  const video = post.postFormat === "video" ? embedUrl(post.formatUrl) : null;
  const before = (
    <>
      {post.postFormat === "quote" && post.excerpt && (
        <blockquote className="mb-10 border-l-4 border-primary pl-6 text-2xl font-medium leading-snug text-foreground">“{post.excerpt}”</blockquote>
      )}
      {post.postFormat === "video" && video && (
        <div className="mb-10 aspect-video overflow-hidden rounded-2xl border border-border bg-black">
          <iframe src={video} title={`Video: ${post.title}`} className="h-full w-full" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
        </div>
      )}
      {(post.postFormat === "link" || (post.postFormat === "video" && !video)) && post.formatUrl && (
        <a href={post.formatUrl} target="_blank" rel="noopener noreferrer" className="mb-10 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-primary-hover dark:text-primary-foreground">
          {post.postFormat === "video" ? "Watch the video" : "Visit link"} <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
      )}
      {post.postFormat === "gallery" && <Gallery images={post.gallery} title={post.title} />}
    </>
  );

  return (
    <>
      {!preview && <JsonLd data={postJsonLd(post)} />}
      <ArticleLayout
        path={path}
        title={post.title}
        excerpt={post.excerpt}
        categoryLabel={categoryName(post.categories[0]) ?? "Article"}
        categoryHref={post.categories[0] ? `/blog?category=${post.categories[0]}` : "/blog"}
        cover={post.cover}
        coverAlt={post.coverAlt}
        author={{ id: "post-author", name: post.authorName, role: "Author", bio: "Writes about AI, automation and practical technology for WebAIAutomation." }}
        publishedAt={post.publishedAt}
        updatedAt={post.updatedAt}
        readingTime={post.readingTime}
        body={<PostBody content={post.content} />}
        toc={postTableOfContents(post.content)}
        beforeContent={before}
        afterContent={post.postFormat !== "gallery" && post.gallery.length > 0 ? <Gallery images={post.gallery} title={post.title} /> : undefined}
        tags={post.tags}
        breadcrumbs={[
          { name: "Blog", href: "/blog" },
          { name: post.title, href: path },
        ]}
        tools={[]}
        related={related}
        relatedTitle="Related articles"
      />
    </>
  );
}
