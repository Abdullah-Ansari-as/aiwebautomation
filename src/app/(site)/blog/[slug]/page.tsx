import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PostArticle } from "@/components/blog/post-article";
import { postMetadata } from "@/lib/post-metadata";
import { getPublishedPostBySlug, getPublishedPosts } from "@/lib/server/public-posts";

/**
 * Articles are the posts written in the admin (Website → Posts). Published
 * posts are prerendered at build time; newer ones render on their first visit
 * and are cached (refreshed when a post is saved). Allowing this segment to
 * block on `params` during client navigation keeps the full article HTML in
 * the output instead of a Suspense placeholder.
 */
export const instant = false;

export async function generateStaticParams() {
  const slugs = (await getPublishedPosts()).map((p) => ({ slug: p.slug }));
  // Cache Components needs at least one entry; with no posts yet this one just renders "not found".
  return slugs.length > 0 ? slugs : [{ slug: "no-posts-yet" }];
}

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedPostBySlug(slug);
  return post ? postMetadata(post) : { title: "Article not found" };
}

export default async function ArticlePage({ params }: PageProps<"/blog/[slug]">) {
  const { slug } = await params;
  const post = await getPublishedPostBySlug(slug);
  if (!post) notFound();
  return <PostArticle post={post} />;
}
