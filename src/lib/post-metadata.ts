import type { Metadata } from "next";
import { siteConfig } from "@/data/site";
import { postPath } from "./post-options";
import { absoluteUrl } from "./seo";

/** The fields of a post that drive its page metadata (public posts and admin previews). */
export interface PostMetaSource {
  slug: string;
  title: string;
  excerpt: string;
  cover: string;
  coverAlt: string;
  tags: string[];
  authorName: string;
  publishedAt: string;
  updatedAt: string;
  seo: {
    title: string;
    description: string;
    focusKeyword: string;
    additionalKeywords: string[];
    canonicalUrl: string | null;
    robotsIndex: boolean;
    robotsFollow: boolean;
    ogTitle: string;
    ogDescription: string;
    ogImage: string | null;
    twitterTitle: string;
    twitterDescription: string;
    twitterImage: string | null;
  };
}

/** Page <head> for an admin-written post, built from its SEO fields (with sensible fallbacks). */
export function postMetadata(post: PostMetaSource): Metadata {
  const path = postPath(post.slug);
  const title = post.seo.title.trim() || post.title;
  const description = (post.seo.description.trim() || post.excerpt || `${post.title} — ${siteConfig.name}`).slice(0, 300);
  const canonical = post.seo.canonicalUrl || absoluteUrl(path);
  const fullTitle = `${title} | ${siteConfig.name}`;
  const ogImage = absoluteUrl(post.seo.ogImage || post.cover);
  const twitterImage = absoluteUrl(post.seo.twitterImage || post.seo.ogImage || post.cover);
  const keywords = [post.seo.focusKeyword, ...post.seo.additionalKeywords].map((k) => k.trim()).filter(Boolean);

  return {
    title,
    description,
    ...(keywords.length > 0 && { keywords }),
    alternates: { canonical },
    robots: { index: post.seo.robotsIndex, follow: post.seo.robotsFollow, googleBot: { index: post.seo.robotsIndex, follow: post.seo.robotsFollow } },
    openGraph: {
      type: "article",
      url: absoluteUrl(path),
      title: post.seo.ogTitle.trim() || fullTitle,
      description: post.seo.ogDescription.trim() || description,
      siteName: siteConfig.name,
      locale: siteConfig.locale,
      images: [{ url: ogImage, alt: post.coverAlt }],
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
      authors: [post.authorName],
      tags: post.tags,
    },
    twitter: {
      card: "summary_large_image",
      title: post.seo.twitterTitle.trim() || post.seo.ogTitle.trim() || fullTitle,
      description: post.seo.twitterDescription.trim() || post.seo.ogDescription.trim() || description,
      site: siteConfig.twitterHandle,
      images: [twitterImage],
    },
  };
}

/** schema.org Article for a post. */
export function postJsonLd(post: PostMetaSource): Record<string, unknown> {
  const path = postPath(post.slug);
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: post.title,
    description: post.seo.description.trim() || post.excerpt,
    image: [absoluteUrl(post.seo.ogImage || post.cover)],
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    author: { "@type": "Person", name: post.authorName },
    publisher: { "@id": `${siteConfig.url}/#organization`, "@type": "Organization", name: siteConfig.name },
    mainEntityOfPage: { "@type": "WebPage", "@id": post.seo.canonicalUrl || absoluteUrl(path) },
    keywords: post.tags.join(", "),
  };
}
