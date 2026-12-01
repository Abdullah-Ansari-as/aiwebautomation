import { Eye } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PostArticle } from "@/components/blog/post-article";
import { Footer } from "@/components/layout/footer";
import { requireAdmin } from "@/lib/auth/session";
import { POSTS_MIN_ROLE, statusLabel } from "@/lib/post-options";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { getPost } from "@/lib/server/posts";
import { DEFAULT_POST_COVER, type PublicPost } from "@/lib/server/public-posts";

export const metadata: Metadata = { title: "Preview", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * Admin-only preview of any post (drafts included), rendered exactly like the
 * public article. Protected by the admin session (proxy + requireAdmin), so
 * unpublished posts are never reachable through a public URL.
 */
export const instant = false;

export default async function PostPreviewPage({ params }: PageProps<"/admin/preview/posts/[id]">) {
  await requireAdmin(POSTS_MIN_ROLE);
  if (!isDatabaseConfigured()) notFound();
  const { id } = await params;
  const post = await getPost(id);
  if (!post) notFound();

  const asPublic: PublicPost = {
    slug: post.slug,
    title: post.title || "(No title)",
    excerpt: post.excerpt,
    cover: post.featuredImage?.url ?? DEFAULT_POST_COVER,
    coverAlt: post.featuredImage?.alt || post.title,
    categories: post.categories,
    tags: post.tags,
    authorName: post.authorName,
    publishedAt: (post.publishedAt ?? post.updatedAt).slice(0, 10),
    updatedAt: post.updatedAt.slice(0, 10),
    publishedTimestamp: post.publishedAt ?? post.updatedAt,
    readingTime: post.readingTime,
    isFeatured: post.isFeatured,
    indexable: post.seo.robotsIndex,
    content: post.content,
    featuredImage: post.featuredImage,
    gallery: post.gallery,
    postFormat: post.postFormat,
    formatUrl: post.formatUrl,
    relatedSlugs: post.relatedSlugs,
    seo: post.seo,
  };

  return (
    <>
      <div className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-primary px-4 py-2.5 text-sm text-white dark:text-primary-foreground">
        <span className="inline-flex items-center gap-2 font-medium">
          <Eye className="h-4 w-4" aria-hidden="true" /> Preview · {statusLabel(post.effectiveStatus)} — only visible to signed-in admins
        </span>
        <Link href={`/admin/posts/${post.id}/edit`} className="underline underline-offset-2">
          Back to editor
        </Link>
      </div>
      <main id="main-content" className="pb-16">
        <PostArticle post={asPublic} preview />
      </main>
      <Footer />
    </>
  );
}
