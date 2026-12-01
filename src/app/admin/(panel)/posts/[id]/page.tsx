import { ArrowLeft, ExternalLink, Eye, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { NoDatabaseNotice, Notice, Row, linkButton, linkButtonOutline } from "@/components/admin/admin-kit";
import { Card } from "@/components/admin/admin-ui";
import { PostRowActions } from "@/components/admin/posts/post-row-actions";
import { PostStatusBadge } from "@/components/admin/posts/post-status-badge";
import { PostBody } from "@/components/blog/post-body";
import { Badge } from "@/components/shared/badge";
import { requireAdmin } from "@/lib/auth/session";
import { POST_FORMATS, POSTS_MIN_ROLE, postPath } from "@/lib/post-options";
import { analyzeSeo, effectiveSeoDescription, effectiveSeoTitle } from "@/lib/post-seo";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { getPost, listCategories } from "@/lib/server/posts";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Post" };

export default async function PostDetailPage({ params }: PageProps<"/admin/posts/[id]">) {
  await requireAdmin(POSTS_MIN_ROLE);
  if (!isDatabaseConfigured()) return <NoDatabaseNotice />;
  const { id } = await params;
  const [post, categories] = await Promise.all([getPost(id), listCategories()]);
  if (!post) notFound();
  const categoryName = new Map(categories.map((c) => [c.slug, c.name]));
  const status = post.effectiveStatus;
  const seo = analyzeSeo({
    title: post.title,
    seoTitle: post.seo.title,
    seoDescription: post.seo.description,
    excerpt: post.excerpt,
    focusKeyword: post.seo.focusKeyword,
    slug: post.slug,
    contentText: post.contentText,
    hasFeaturedImage: Boolean(post.featuredImage),
  });

  return (
    <>
      <Link href="/admin/posts" className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All posts
      </Link>
      <AdminPageHeader
        title={post.title}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <PostStatusBadge status={status} />
            <span className="font-mono text-xs">{postPath(post.slug)}</span>
          </span>
        }
        action={
          status !== "trash" && (
            <Link href={`/admin/posts/${post.id}/edit`} className={linkButton}>
              <Pencil className="h-4 w-4" aria-hidden="true" /> Edit Post
            </Link>
          )
        }
      />

      {status === "scheduled" && post.publishedAt && <Notice tone="success">Scheduled: this post goes live automatically on {formatDateTime(post.publishedAt)}.</Notice>}
      {status === "trash" && <Notice>This post is in the Trash and isn&apos;t shown on the website. Restore it to edit or publish it again.</Notice>}

      <div className="mb-6 flex flex-wrap gap-2">
        <Link href={`/admin/preview/posts/${post.id}`} target="_blank" className={linkButtonOutline}>
          <Eye className="h-4 w-4" aria-hidden="true" /> Preview
        </Link>
        {status === "published" && (
          <Link href={postPath(post.slug)} target="_blank" className={linkButtonOutline}>
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> View Published Article
          </Link>
        )}
        <PostRowActions id={post.id} status={status} slug={post.slug} layout="toolbar" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <Card>
            {post.featuredImage && (
              <figure className="border-b border-border">
                <div className="relative aspect-[1200/630] bg-surface-muted">
                  <Image src={post.featuredImage.url} alt={post.featuredImage.alt || post.title} fill sizes="(min-width: 1280px) 800px, 100vw" unoptimized className="rounded-t-[var(--radius-card)] object-cover" />
                </div>
                {post.featuredImage.caption && <figcaption className="px-5 py-2 text-sm text-muted-foreground">{post.featuredImage.caption}</figcaption>}
              </figure>
            )}
            <div className="p-5 sm:p-8">
              {post.excerpt && <p className="mb-6 text-lg leading-relaxed text-muted-foreground">{post.excerpt}</p>}
              <PostBody content={post.content} />
            </div>
          </Card>

          {post.gallery.length > 0 && (
            <Card title={`Gallery (${post.gallery.length})`}>
              <ul className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
                {post.gallery.map((image, i) => (
                  <li key={image.url + i}>
                    <div className="relative aspect-video overflow-hidden rounded-lg border border-border bg-surface-muted">
                      <Image src={image.url} alt={image.alt || `Gallery image ${i + 1}`} fill sizes="300px" unoptimized className="object-cover" />
                    </div>
                    {image.caption && <p className="mt-1 text-xs text-muted-foreground">{image.caption}</p>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card title="Details">
            <dl className="space-y-4 p-5">
              <Row label="Author">{post.authorName}</Row>
              <Row label="Status">
                <PostStatusBadge status={status} />
              </Row>
              <Row label={status === "scheduled" ? "Scheduled for" : "Publish date"}>{post.publishedAt ? formatDateTime(post.publishedAt) : "—"}</Row>
              <Row label="Last updated">{formatDateTime(post.updatedAt)}</Row>
              <Row label="Created">{formatDateTime(post.createdAt)}</Row>
              <Row label="Categories">{post.categories.length ? post.categories.map((c) => categoryName.get(c) ?? c).join(", ") : "—"}</Row>
              <Row label="Tags">
                {post.tags.length ? (
                  <span className="flex flex-wrap gap-1">
                    {post.tags.map((t) => (
                      <Badge key={t}>{t}</Badge>
                    ))}
                  </span>
                ) : (
                  "—"
                )}
              </Row>
              <Row label="Format">{POST_FORMATS.find((f) => f.value === post.postFormat)?.label ?? post.postFormat}</Row>
              <Row label="Reading time">{post.readingTime} min</Row>
              <Row label="Featured post">{post.isFeatured ? "Yes" : "No"}</Row>
              <Row label="Comments / trackbacks">
                {post.allowComments ? "Allowed" : "Off"} / {post.allowTrackbacks ? "Allowed" : "Off"}
              </Row>
            </dl>
          </Card>

          <Card title={`SEO · score ${seo.score}/100`}>
            <dl className="space-y-4 p-5">
              <Row label="SEO title">{effectiveSeoTitle({ seoTitle: post.seo.title, title: post.title })}</Row>
              <Row label="Meta description">{effectiveSeoDescription({ seoDescription: post.seo.description, excerpt: post.excerpt }) || "—"}</Row>
              <Row label="Focus keyword">{post.seo.focusKeyword || "—"}</Row>
              {post.seo.additionalKeywords.length > 0 && <Row label="Additional keywords">{post.seo.additionalKeywords.join(", ")}</Row>}
              <Row label="Canonical URL">{post.seo.canonicalUrl ?? "This page's own URL"}</Row>
              <Row label="Robots">
                {post.seo.robotsIndex ? "index" : "noindex"}, {post.seo.robotsFollow ? "follow" : "nofollow"}
              </Row>
              <Row label="Social title">{post.seo.ogTitle || "Same as SEO title"}</Row>
            </dl>
          </Card>

          {post.internalNotes && (
            <Card title="Internal notes">
              <p className="whitespace-pre-wrap p-5 text-sm text-foreground">{post.internalNotes}</p>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
