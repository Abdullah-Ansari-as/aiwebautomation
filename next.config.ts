import type { NextConfig } from "next";
import wordpressPosts from "./src/data/wordpress-redirects.json";

/** Built-in demo articles removed on 2026-12-03; their URLs now go to the blog. */
const removedDemoArticles = [
  "machine-learning-basics-for-business", "how-ai-is-changing-saas", "ai-coding-assistants-for-developers", "cloud-ai-platforms-explained",
  "ai-adoption-roadmap-for-small-business", "responsible-ai-use-at-work", "best-ai-writing-tools-compared", "chatgpt-vs-claude-vs-gemini",
  "what-is-ai-workflow-automation", "zapier-vs-make-vs-n8n", "ai-productivity-habits-for-teams", "how-large-language-models-work",
];

/** Articles imported from the old WordPress site (scripts/import-wordpress.mjs --write-redirects). */
const wordpressRedirects: { id: string; slug: string; oldSlugs?: string[]; skipSlugPath?: boolean }[] = wordpressPosts;

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  experimental: {
    // Long articles (rich-text JSON) are saved through a Server Action; images upload separately.
    serverActions: { bodySizeLimit: "2mb" },
  },
  images: {
    formats: ["image/avif", "image/webp"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  /**
   * Add 301 redirects here if legacy URLs from a previous version of the site
   * need to be preserved, e.g. { source: "/old-post", destination: "/blog/new-post", permanent: true }.
   */
  async redirects() {
    return [
      // Old demo admin sections, now combined into the content library.
      { source: "/admin/tools", destination: "/admin/content", permanent: false },
      { source: "/admin/articles", destination: "/admin/content?tab=articles", permanent: false },
      { source: "/admin/categories", destination: "/admin/content?tab=categories", permanent: false },
      // Browsers still ask for /favicon.ico; the site icon is app/icon.svg.
      { source: "/favicon.ico", destination: "/icon.svg", permanent: true },
      ...removedDemoArticles.map((slug) => ({ source: `/blog/${slug}`, destination: "/blog", permanent: true })),
      // Old WordPress article URLs (/<slug>/, earlier slugs and ?p=<id> short links) → the imported posts, as 301s.
      ...wordpressRedirects.flatMap((post) => [
        ...[...(post.skipSlugPath ? [] : [post.slug]), ...(post.oldSlugs ?? [])].map((from) => ({ source: `/${from}`, destination: `/blog/${post.slug}`, statusCode: 301 })),
        { source: "/", has: [{ type: "query" as const, key: "p", value: post.id }], destination: `/blog/${post.slug}`, statusCode: 301 },
      ]),
    ];
  },
  /**
   * Baseline security headers for every response. HSTS is added by nginx
   * once HTTPS is live (see docs/ORACLE-CLOUD-DEPLOYMENT.md).
   */
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
        ],
      },
      // Private client links (secret token in the URL): never indexed, never sent on as a referrer.
      ...["/portal/:path*", "/onboarding/:path*", "/invoice/:path*"].map((source) => ({
        source,
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      })),
    ];
  },
};

export default nextConfig;
