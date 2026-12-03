"use client";

import { MessageCircle } from "lucide-react";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

/** The chat widget adds its host element (with data-waa-chat) to <body> once it has loaded. */
function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.body, { childList: true });
  return () => observer.disconnect();
}
const widgetOnPage = () => Boolean(document.querySelector("[data-waa-chat]"));
const notOnServer = () => false;

/**
 * "Try the live demo": opens the site's own chat assistant (the widget picks
 * up clicks on [data-waa-chat-open]). Shown only once the widget is on the
 * page, so it never appears as a dead button when no assistant is switched on.
 */
export function LiveDemoButton({ className, label = "Try the live demo" }: { className?: string; label?: string }) {
  const ready = useSyncExternalStore(subscribe, widgetOnPage, notOnServer);
  if (!ready) return null;
  return (
    <button
      type="button"
      data-waa-chat-open
      className={cn(
        "inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-6 text-[0.95rem] font-medium text-foreground transition-colors hover:border-primary/50",
        className,
      )}
    >
      <MessageCircle className="h-4 w-4" aria-hidden="true" /> {label}
    </button>
  );
}
