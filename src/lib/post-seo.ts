import { SEO_GUIDE, countWords, slugify } from "./post-options";

/**
 * Simple on-page SEO checks for the post editor (similar in spirit to Rank
 * Math). These are suggestions, not a promise of rankings.
 */

export interface SeoCheckInput {
  title: string;
  seoTitle: string;
  seoDescription: string;
  excerpt: string;
  focusKeyword: string;
  slug: string;
  contentText: string;
  hasFeaturedImage: boolean;
}

export interface SeoCheck {
  id: string;
  label: string;
  status: "good" | "warn" | "bad";
  hint: string;
}

const has = (haystack: string, needle: string) => needle.length > 0 && haystack.toLowerCase().includes(needle.toLowerCase());

export function effectiveSeoTitle(input: Pick<SeoCheckInput, "seoTitle" | "title">): string {
  return input.seoTitle.trim() || input.title.trim();
}

export function effectiveSeoDescription(input: Pick<SeoCheckInput, "seoDescription" | "excerpt">): string {
  return input.seoDescription.trim() || input.excerpt.trim();
}

export function analyzeSeo(input: SeoCheckInput): { checks: SeoCheck[]; score: number } {
  const keyword = input.focusKeyword.trim();
  const title = effectiveSeoTitle(input);
  const description = effectiveSeoDescription(input);
  const words = countWords(input.contentText);
  const checks: SeoCheck[] = [];

  if (!keyword) {
    checks.push({ id: "keyword", label: "Focus keyword", status: "bad", hint: "Add the main phrase people would search for, e.g. “emergency plumber dallas”." });
  } else {
    checks.push({
      id: "keyword-title",
      label: "Focus keyword in SEO title",
      status: has(title, keyword) ? "good" : "bad",
      hint: has(title, keyword) ? "Nice — the title contains the keyword." : "Use the focus keyword in the SEO title, ideally near the start.",
    });
    checks.push({
      id: "keyword-description",
      label: "Focus keyword in meta description",
      status: has(description, keyword) ? "good" : "warn",
      hint: has(description, keyword) ? "The description mentions the keyword." : "Mention the focus keyword in the meta description.",
    });
    const keywordSlug = slugify(keyword);
    checks.push({
      id: "keyword-url",
      label: "Focus keyword in URL",
      status: keywordSlug && input.slug.includes(keywordSlug) ? "good" : "warn",
      hint: keywordSlug && input.slug.includes(keywordSlug) ? "The URL contains the keyword." : `Consider a URL like /blog/${keywordSlug || "your-keyword"}.`,
    });
    const occurrences = keyword ? input.contentText.toLowerCase().split(keyword.toLowerCase()).length - 1 : 0;
    checks.push({
      id: "keyword-content",
      label: "Focus keyword in content",
      status: occurrences >= 2 ? "good" : occurrences === 1 ? "warn" : "bad",
      hint: occurrences >= 2 ? `Used ${occurrences} times — good.` : occurrences === 1 ? "Used once. Mention it naturally a couple more times." : "The keyword doesn't appear in the article yet.",
    });
  }

  const titleLength = title.length;
  checks.push({
    id: "title-length",
    label: "SEO title length",
    status: titleLength >= SEO_GUIDE.titleMin && titleLength <= SEO_GUIDE.titleMax ? "good" : titleLength === 0 ? "bad" : "warn",
    hint: `${titleLength} characters. Aim for ${SEO_GUIDE.titleMin}–${SEO_GUIDE.titleMax} so Google shows it in full.`,
  });

  const descriptionLength = description.length;
  checks.push({
    id: "description-length",
    label: "Meta description length",
    status: descriptionLength >= SEO_GUIDE.descriptionMin && descriptionLength <= SEO_GUIDE.descriptionMax ? "good" : descriptionLength === 0 ? "bad" : "warn",
    hint: descriptionLength === 0 ? "Write a meta description (or an excerpt) that makes people want to click." : `${descriptionLength} characters. Aim for ${SEO_GUIDE.descriptionMin}–${SEO_GUIDE.descriptionMax}.`,
  });

  checks.push({
    id: "content-length",
    label: "Article length",
    status: words >= SEO_GUIDE.contentWordsMin ? "good" : words >= 300 ? "warn" : "bad",
    hint: `${words} words. In-depth articles (${SEO_GUIDE.contentWordsMin}+ words) usually perform better.`,
  });

  checks.push({
    id: "featured-image",
    label: "Featured image",
    status: input.hasFeaturedImage ? "good" : "warn",
    hint: input.hasFeaturedImage ? "Set — it's also used when the post is shared." : "Add a featured image: it shows on the blog and when the post is shared.",
  });

  const points = checks.reduce((sum, c) => sum + (c.status === "good" ? 2 : c.status === "warn" ? 1 : 0), 0);
  return { checks, score: Math.round((points / (checks.length * 2)) * 100) };
}
