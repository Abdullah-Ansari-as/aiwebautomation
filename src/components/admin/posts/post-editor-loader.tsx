"use client";

import { Loader2 } from "lucide-react";
import dynamic from "next/dynamic";

/**
 * The editor runs only in the browser: it shows dates in the editor's own
 * time zone and the rich-text editor needs the DOM.
 */
export const PostEditorLoader = dynamic(() => import("./post-editor").then((m) => m.PostEditor), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-[30rem] items-center justify-center rounded-[var(--radius-card)] border border-border bg-surface text-sm text-muted-foreground">
      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> Loading editor…
    </div>
  ),
});
