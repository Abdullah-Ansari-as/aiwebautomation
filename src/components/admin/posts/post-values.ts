import { EMPTY_DOC, type PostDoc } from "@/lib/post-content";
import type { PostFormat } from "@/lib/post-options";
import type { PostDetail } from "@/lib/server/posts";

/** Shapes shared by the post editor (client) and the admin pages that load it (server). */

export interface PostImageValue {
  url: string;
  alt: string;
  caption: string;
  width: number | null;
  height: number | null;
}

export interface PostEditorValues {
  title: string;
  slug: string;
  slugTouched: boolean;
  excerpt: string;
  content: PostDoc;
  contentText: string;
  featuredImage: PostImageValue | null;
  gallery: PostImageValue[];
  categories: string[];
  tags: string[];
  authorId: string;
  visibility: "public" | "private";
  /** ISO timestamp of the publish date/time, or "" (publish now). */
  publishedAt: string;
  postFormat: PostFormat;
  formatUrl: string;
  allowComments: boolean;
  allowTrackbacks: boolean;
  isFeatured: boolean;
  internalNotes: string;
  relatedSlugs: string[];
  seo: {
    title: string;
    description: string;
    focusKeyword: string;
    additionalKeywords: string[];
    canonicalUrl: string;
    robotsIndex: boolean;
    robotsFollow: boolean;
    ogTitle: string;
    ogDescription: string;
    ogImage: string;
    twitterTitle: string;
    twitterDescription: string;
    twitterImage: string;
  };
}

export function emptyPostValues(authorId: string): PostEditorValues {
  return {
    title: "",
    slug: "",
    slugTouched: false,
    excerpt: "",
    content: EMPTY_DOC,
    contentText: "",
    featuredImage: null,
    gallery: [],
    categories: [],
    tags: [],
    authorId,
    visibility: "public",
    publishedAt: "",
    postFormat: "standard",
    formatUrl: "",
    allowComments: false,
    allowTrackbacks: false,
    isFeatured: false,
    internalNotes: "",
    relatedSlugs: [],
    seo: { title: "", description: "", focusKeyword: "", additionalKeywords: [], canonicalUrl: "", robotsIndex: true, robotsFollow: true, ogTitle: "", ogDescription: "", ogImage: "", twitterTitle: "", twitterDescription: "", twitterImage: "" },
  };
}

/** Editor values for an existing post. */
export function toEditorValues(post: PostDetail): PostEditorValues {
  return {
    title: post.title,
    slug: post.slug,
    slugTouched: true,
    excerpt: post.excerpt,
    content: post.content,
    contentText: post.contentText,
    featuredImage: post.featuredImage,
    gallery: post.gallery,
    categories: post.categories,
    tags: post.tags,
    authorId: post.authorId,
    visibility: post.visibility,
    publishedAt: post.publishedAt ?? "",
    postFormat: post.postFormat,
    formatUrl: post.formatUrl ?? "",
    allowComments: post.allowComments,
    allowTrackbacks: post.allowTrackbacks,
    isFeatured: post.isFeatured,
    internalNotes: post.internalNotes,
    relatedSlugs: post.relatedSlugs,
    seo: {
      ...post.seo,
      canonicalUrl: post.seo.canonicalUrl ?? "",
      ogImage: post.seo.ogImage ?? "",
      twitterImage: post.seo.twitterImage ?? "",
    },
  };
}
