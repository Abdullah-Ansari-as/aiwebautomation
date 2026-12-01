import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { NoDatabaseNotice, Notice } from "@/components/admin/admin-kit";
import { PostEditorLoader } from "@/components/admin/posts/post-editor-loader";
import { PostRowActions } from "@/components/admin/posts/post-row-actions";
import { toEditorValues } from "@/components/admin/posts/post-values";
import { requireAdmin } from "@/lib/auth/session";
import { POSTS_MIN_ROLE } from "@/lib/post-options";
import { getAppUrl } from "@/lib/server/app-url";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { getPost, listAuthors, listCategories, listRelatedOptions, listTagSuggestions } from "@/lib/server/posts";

export const metadata: Metadata = { title: "Edit Post" };

export default async function EditPostPage({ params, searchParams }: PageProps<"/admin/posts/[id]/edit">) {
  await requireAdmin(POSTS_MIN_ROLE);
  if (!isDatabaseConfigured()) return <NoDatabaseNotice />;
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const post = await getPost(id);
  if (!post) notFound();
  const flash = typeof query.saved === "string" ? query.saved.slice(0, 80) : undefined;

  return (
    <>
      <Link href={`/admin/posts/${post.id}`} className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to post
      </Link>
      <AdminPageHeader title="Edit Post" description={post.title} />
      {post.status === "trash" ? (
        <>
          <Notice>This post is in the Trash, so it can&apos;t be edited. Restore it first.</Notice>
          <PostRowActions id={post.id} status="trash" slug={post.slug} layout="toolbar" />
        </>
      ) : (
        <PostEditorLoader
          postId={post.id}
          status={post.effectiveStatus}
          initial={toEditorValues(post)}
          authors={await listAuthors()}
          categories={await listCategories()}
          tagSuggestions={await listTagSuggestions()}
          relatedOptions={await listRelatedOptions(post.id)}
          siteUrl={getAppUrl()}
          createdAt={post.createdAt}
          updatedAt={post.updatedAt}
          flash={flash}
        />
      )}
    </>
  );
}
