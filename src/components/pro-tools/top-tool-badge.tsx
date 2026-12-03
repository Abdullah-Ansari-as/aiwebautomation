import { Star } from "lucide-react";
import { TOP_TOOL_BADGE } from "@/data/pro-tools";
import { cn } from "@/lib/utils";

/** "★ Most Popular" trust badge for the flagship Pro Tool. */
export function TopToolBadge({ className, size = "md" }: { className?: string; size?: "sm" | "md" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 font-semibold text-amber-700 dark:text-amber-300",
        size === "sm" ? "px-2 py-0.5 text-[0.68rem]" : "px-2.5 py-1 text-xs",
        className,
      )}
    >
      <Star className={cn("fill-current", size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5")} aria-hidden="true" />
      {TOP_TOOL_BADGE}
    </span>
  );
}
