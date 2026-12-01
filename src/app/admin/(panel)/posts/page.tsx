import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { EmptyBlock, LinkTabs, NoDatabaseNotice, linkButton, linkButtonOutline } from "@/components/admin/admin-kit";
import { fieldClass } from "@/components/admin/admin-ui";
import { PostRowActions } from "@/components/admin/posts/post-row-actions";
import { PostStatusBadge } from "@/components/admin/posts/post-status-badge";
import { requireAdmin } from "@/lib/auth/session";
import { POST_SORTS, POSTS_MIN_ROLE, type PostSort } from "@/lib/post-options";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { listCategories, listPosts, type PostListTab } from "@/lib/server/posts";
import { cn, formatDay } from "@/lib/utils";

export const metadata: Metadata = { title: "Posts" };

const TABS: { value: PostListTab; label: string }[] = [
  { value: "all", label: "All" },
  { value: "published", label: "Published" },
  { value: "draft", label: "Drafts" },
  { value: "scheduled", label: "Scheduled" },
  { value: "private", label: "Private" },
  { value: "trash", label: "Trash" },
];

export default async function PostsPage({ searchParams }: PageProps<"/admin/posts">) {
  await requireAdmin(POSTS_MIN_ROLE);
  if (!isDatabaseConfigured()) return <NoDatabaseNotice />;
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const tab = TABS.find((t) => t.value === one(params.tab))?.value ?? "all";
  const sort = (POST_SORTS.find((s) => s.value === one(params.sort))?.value ?? "newest") as PostSort;
  const q = one(params.q).slice(0, 100);
  const page = Number(one(params.page)) || 1;
  const [{ items, total, page: current, pages, counts }, categories] = await Promise.all([listPosts({ tab, q, sort, page }), listCategories()]);
  const categoryName = new Map(categories.map((c) => [c.slug, c.name]));

  const href = (changes: Record<string, string | number | null>) => {
    const next = new URLSearchParams();
    const merged = { tab, q, sort, page: String(current), ...changes };
    for (const [k, v] of Object.entries(merged)) if (v !== null && v !== "" && !(k === "tab" && v === "all") && !(k === "sort" && v === "newest") && !(k === "page" && String(v) === "1")) next.set(k, String(v));
    const query = next.toString();
    return `/admin/posts${query ? `?${query}` : ""}`;
  };

  return (
    <>
      <AdminPageHeader
        title="Posts"
        description="Manage your website articles and blog posts."
        action={
          <Link href="/admin/posts/new" className={linkButton}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Create New Post
          </Link>
        }
      />

      <LinkTabs label="Filter posts by status" active={tab} tabs={TABS.map((t) => ({ value: t.value, label: t.label, href: href({ tab: t.value, page: null }), count: counts[t.value] }))} />

      <form method="get" action="/admin/posts" className="mb-5 flex flex-col gap-2 sm:flex-row">
        {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input type="search" name="q" defaultValue={q} placeholder="Search by title or URL slug…" aria-label="Search posts" className={cn(fieldClass, "h-10 pl-9")} />
        </div>
        <select name="sort" defaultValue={sort} aria-label="Sort posts" className={cn(fieldClass, "h-10 sm:w-48")}>
          {POST_SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <button type="submit" className={linkButtonOutline}>
          Apply
        </button>
      </form>

      {items.length === 0 ? (
        <EmptyBlock
          title={q ? "No posts match your search" : tab === "trash" ? "The Trash is empty" : tab === "all" ? "No posts yet" : `No ${TABS.find((t) => t.value === tab)?.label.toLowerCase()} posts`}
          action={
            tab === "all" &&
            !q && (
              <Link href="/admin/posts/new" className={linkButton}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Write your first post
              </Link>
            )
          }
        >
          {q ? "Try a different word, or clear the search." : "New articles you write here appear on the website's blog when you publish them. The original articles stay as they are."}
        </EmptyBlock>
      ) : (
        <ul className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-soft">
          {items.map((post) => {
            const date = post.status === "published" || post.status === "scheduled" ? post.publishedAt : null;
            return (
              <li key={post.id} className="grid gap-4 border-b border-border px-4 py-4 last:border-b-0 sm:px-5 md:grid-cols-[6rem_minmax(0,1fr)_auto] md:items-center">
                <Link href={`/admin/posts/${post.id}`} className="relative hidden aspect-video overflow-hidden rounded-lg border border-border bg-surface-muted md:block" tabIndex={-1} aria-hidden="true">
                  {post.featuredImage && <Image src={post.featuredImage.url} alt="" fill sizes="96px" unoptimized className="object-cover" />}
                </Link>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/posts/${post.id}`} className="truncate font-medium text-foreground hover:text-primary">
                      {post.title}
                    </Link>
                    <PostStatusBadge status={post.status} />
                  </div>
                  {post.excerpt && <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{post.excerpt}</p>}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {post.authorName}
                    {post.categories.length > 0 && <> · {post.categories.map((c) => categoryName.get(c) ?? c).join(", ")}</>} ·{" "}
                    {date ? (
                      <>
                        {post.status === "scheduled" ? "Scheduled for " : "Published "}
                        <time dateTime={date}>{formatDay(date)}</time>
                      </>
                    ) : (
                      <>
                        Last updated <time dateTime={post.updatedAt}>{formatDay(post.updatedAt)}</time>
                      </>
                    )}{" "}
                    · <span className="font-mono">/blog/{post.slug}</span>
                  </p>
                </div>
                <PostRowActions id={post.id} status={post.status} slug={post.slug} />
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-5 flex items-center justify-between gap-3 text-sm">
          <span className="text-muted-foreground">
            Page {current} of {pages} · {total} posts
          </span>
          <div className="flex gap-2">
            {current > 1 ? (
              <Link href={href({ page: current - 1 })} className={linkButtonOutline}>
                <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Previous
              </Link>
            ) : null}
            {current < pages ? (
              <Link href={href({ page: current + 1 })} className={linkButtonOutline}>
                Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        </nav>
      )}
    </>
  );
}
