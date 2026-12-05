import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { NoDatabaseNotice } from "@/components/admin/admin-kit";
import { PostEditorLoader } from "@/components/admin/posts/post-editor-loader";
import { emptyPostValues } from "@/components/admin/posts/post-values";
import { requireAdmin } from "@/lib/auth/session";
import { POSTS_MIN_ROLE } from "@/lib/post-options";
import { getAppUrl } from "@/lib/server/app-url";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { DEFAULT_POST_AUTHOR, listAuthors, listCategories, listRelatedOptions, listTagSuggestions } from "@/lib/server/posts";

export const metadata: Metadata = { title: "Create New Post" };

export default async function NewPostPage() {
  await requireAdmin(POSTS_MIN_ROLE);
  if (!isDatabaseConfigured()) return <NoDatabaseNotice />;
  const [authors, categories, tagSuggestions, relatedOptions] = await Promise.all([listAuthors(), listCategories(), listTagSuggestions(), listRelatedOptions(null)]);
  // New posts are published as "Hannah" unless the writer picks another name.
  const authorId = authors.some((a) => a.id === DEFAULT_POST_AUTHOR.id) ? DEFAULT_POST_AUTHOR.id : authors[0].id;

  return (
    <>
      <Link href="/admin/posts" className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All posts
      </Link>
      <AdminPageHeader title="Create New Post" description="Write the article, add images and SEO details, then save it as a draft or publish it." />
      <PostEditorLoader
        postId={null}
        status={null}
        initial={emptyPostValues(authorId)}
        authors={authors}
        categories={categories}
        tagSuggestions={tagSuggestions}
        relatedOptions={relatedOptions}
        siteUrl={getAppUrl()}
        createdAt={null}
        updatedAt={null}
      />
    </>
  );
}
