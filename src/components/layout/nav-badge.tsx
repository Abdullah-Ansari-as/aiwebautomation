import { Star } from "lucide-react";

/** Small star badge on a menu item (e.g. "Most Popular" on the flagship Pro Tool). */
export function NavBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-px text-[0.62rem] font-semibold text-amber-700 dark:text-amber-300">
      <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
      {label}
    </span>
  );
}
