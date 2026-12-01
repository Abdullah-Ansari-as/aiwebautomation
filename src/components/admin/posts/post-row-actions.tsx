"use client";

import { Copy, ExternalLink, Eye, Loader2, Pencil, RotateCcw, Trash2, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deletePostAction, duplicatePostAction, restorePostAction, trashPostAction } from "@/lib/actions/posts";
import type { ActionState } from "@/lib/actions/types";
import { postPath, type PostStatus } from "@/lib/post-options";
import { cn } from "@/lib/utils";

const small = "inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary disabled:opacity-50";

/** View / Edit / Duplicate / Trash (or Restore / Delete forever) for one post. */
export function PostRowActions({ id, status, slug, layout = "row" }: { id: string; status: PostStatus; slug: string; layout?: "row" | "toolbar" }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [running, setRunning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = (name: string, action: () => Promise<ActionState>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setRunning(name);
    setError(null);
    startTransition(async () => {
      const result = await action();
      setRunning(null);
      if (result.error) return setError(result.error);
      if (result.redirectTo) router.push(result.redirectTo);
      else router.refresh();
    });
  };
  const spinner = (name: string) => running === name && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />;
  const cls = layout === "toolbar" ? "inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary disabled:opacity-50" : small;

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1.5">
        {status === "trash" ? (
          <>
            <button type="button" disabled={pending} onClick={() => run("restore", () => restorePostAction(id))} className={cls}>
              {spinner("restore") || <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />} Restore
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => run("delete", () => deletePostAction(id), "Delete this post permanently? This can't be undone.")}
              className={cn(cls, "border-danger/30 text-danger hover:border-danger hover:text-danger")}
            >
              {spinner("delete") || <XCircle className="h-3.5 w-3.5" aria-hidden="true" />} Delete permanently
            </button>
          </>
        ) : (
          <>
            {status === "published" ? (
              <Link href={postPath(slug)} target="_blank" className={cls}>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> View
              </Link>
            ) : (
              <Link href={`/admin/preview/posts/${id}`} target="_blank" className={cls}>
                <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Preview
              </Link>
            )}
            <Link href={`/admin/posts/${id}/edit`} className={cls}>
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
            </Link>
            <button type="button" disabled={pending} onClick={() => run("duplicate", () => duplicatePostAction(id))} className={cls}>
              {spinner("duplicate") || <Copy className="h-3.5 w-3.5" aria-hidden="true" />} Duplicate
            </button>
            <button type="button" disabled={pending} onClick={() => run("trash", () => trashPostAction(id), "Move this post to the Trash? It disappears from the website, and you can restore it later.")} className={cn(cls, "hover:border-danger/50 hover:text-danger")}>
              {spinner("trash") || <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />} Trash
            </button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
