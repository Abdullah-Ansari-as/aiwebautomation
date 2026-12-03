import type { ReactNode } from "react";
import { Logo } from "@/components/layout/logo";
import { siteConfig } from "@/data/site";

/**
 * Frame for the private client pages (onboarding form, client portal): no
 * site navigation, just the brand and a contact line.
 */
export function PrivateShell({ children, width = "max-w-3xl" }: { children: ReactNode; width?: string }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-surface/80 backdrop-blur">
        <div className={`mx-auto flex h-16 items-center justify-between px-4 ${width}`}>
          <Logo />
          <a href={`mailto:${siteConfig.email}`} className="hidden text-sm text-muted-foreground hover:text-foreground sm:inline">
            {siteConfig.email}
          </a>
        </div>
      </header>
      <main id="main-content" className={`mx-auto px-4 py-10 sm:py-14 ${width}`}>
        {children}
      </main>
      <footer className={`mx-auto px-4 pb-10 text-center text-xs text-muted-foreground ${width}`}>
        {siteConfig.name} · Questions? Email <a href={`mailto:${siteConfig.email}`} className="text-primary hover:underline">{siteConfig.email}</a>
      </footer>
    </div>
  );
}
