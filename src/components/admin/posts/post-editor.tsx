"use client";

import { ArrowDown, ArrowUp, ExternalLink, Eye, ImagePlus, Loader2, Plus, Save, Send, Trash2, X } from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { createCategoryAction, savePostAction } from "@/lib/actions/posts";
import { IMAGE_UPLOAD, POST_FORMATS, POST_LIMITS, countWords, normalizeTag, postPath, readingTimeFromText, slugify, statusLabel, type PostStatus } from "@/lib/post-options";
import { analyzeSeo, effectiveSeoDescription, effectiveSeoTitle } from "@/lib/post-seo";
import { cn } from "@/lib/utils";
import { fieldClass } from "../admin-ui";
import { buttonStyles } from "../controls";
import type { PostEditorValues, PostImageValue } from "./post-values";
import { uploadImage } from "./upload-image";

const RichTextEditor = dynamic(() => import("./rich-text-editor"), {
  ssr: false,
  loading: () => <div className="flex min-h-[26rem] items-center justify-center rounded-xl border border-border-strong text-sm text-muted-foreground">Loading editor…</div>,
});

export interface PostEditorProps {
  postId: string | null;
  /** Status visitors currently see (null for a new post). */
  status: PostStatus | null;
  initial: PostEditorValues;
  authors: { id: string; name: string }[];
  categories: { slug: string; name: string; builtIn: boolean }[];
  tagSuggestions: string[];
  relatedOptions: { slug: string; title: string }[];
  siteUrl: string;
  createdAt: string | null;
  updatedAt: string | null;
  flash?: string;
}

type Intent = "draft" | "publish" | "schedule" | "private" | "update";

const pad = (n: number) => String(n).padStart(2, "0");
function toLocalParts(iso: string): { date: string; time: string } {
  if (!iso) return { date: "", time: "" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: "", time: "" };
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}
function fromLocalParts(date: string, time: string): string {
  if (!date) return "";
  const d = new Date(`${date}T${time || "00:00"}`);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

function Section({ title, description, children, id }: { title: string; description?: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="rounded-[var(--radius-card)] border border-border bg-surface shadow-soft" aria-labelledby={id ? `${id}-title` : undefined}>
      <header className="border-b border-border px-5 py-3.5">
        <h2 id={id ? `${id}-title` : undefined} className="font-semibold text-foreground">
          {title}
        </h2>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </header>
      <div className="space-y-4 p-5">{children}</div>
    </section>
  );
}

function Field({ label, htmlFor, error, hint, children, counter }: { label: string; htmlFor: string; error?: string; hint?: ReactNode; children: ReactNode; counter?: string }) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">
          {label}
        </label>
        {counter && <span className="text-xs tabular-nums text-muted-foreground">{counter}</span>}
      </div>
      {children}
      {error ? (
        <p role="alert" className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

function Toggle({ id, label, description, checked, onChange }: { id: string; label: string; description?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-primary)]" />
      <span>
        <span className="block text-sm font-medium text-foreground">{label}</span>
        {description && <span className="block text-xs text-muted-foreground">{description}</span>}
      </span>
    </label>
  );
}

function Thumb({ src, alt, className }: { src: string; alt: string; className?: string }) {
  return <Image src={src} alt={alt} width={480} height={270} unoptimized className={cn("h-full w-full object-cover", className)} />;
}

/** Upload button that reads one or many files. */
function UploadButton({ label, multiple, onFiles, busy, id }: { label: string; multiple?: boolean; onFiles: (files: File[]) => void; busy?: boolean; id: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" onClick={() => input.current?.click()} disabled={busy} className={buttonStyles.outline} aria-describedby={`${id}-help`}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="h-4 w-4" aria-hidden="true" />}
        {busy ? "Uploading…" : label}
      </button>
      <input
        ref={input}
        id={id}
        type="file"
        accept={IMAGE_UPLOAD.accept}
        multiple={multiple}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          if (input.current) input.current.value = "";
          if (files.length) onFiles(files);
        }}
      />
      <span id={`${id}-help`} className="sr-only">
        JPG, PNG, WebP, AVIF or GIF, up to 4 MB.
      </span>
    </>
  );
}

function ImageField({ label, value, onChange, onError, id, withCaption = true }: { label: string; value: PostImageValue | null; onChange: (v: PostImageValue | null) => void; onError: (m: string) => void; id: string; withCaption?: boolean }) {
  const [busy, setBusy] = useState(false);
  const upload = async (files: File[]) => {
    setBusy(true);
    try {
      const image = await uploadImage(files[0]);
      onChange({ url: image.url, width: image.width, height: image.height, alt: value?.alt ?? "", caption: value?.caption ?? "" });
    } catch (error) {
      onError(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      {value ? (
        <div className="relative aspect-[1200/630] overflow-hidden rounded-xl border border-border bg-surface-muted">
          <Thumb src={value.url} alt={value.alt || label} />
        </div>
      ) : (
        <div className="flex aspect-[1200/630] items-center justify-center rounded-xl border border-dashed border-border-strong bg-surface-muted/40 px-4 text-center text-xs text-muted-foreground">No image yet. Recommended: 1200 × 630 px.</div>
      )}
      <div className="flex flex-wrap gap-2">
        <UploadButton id={`${id}-file`} label={value ? "Replace image" : "Upload image"} onFiles={upload} busy={busy} />
        {value && (
          <button type="button" onClick={() => onChange(null)} className={buttonStyles.danger}>
            <Trash2 className="h-4 w-4" aria-hidden="true" /> Remove
          </button>
        )}
      </div>
      {value && (
        <>
          <Field label="Alt text" htmlFor={`${id}-alt`} hint="Describe the image for screen readers and Google.">
            <input id={`${id}-alt`} value={value.alt} maxLength={POST_LIMITS.imageAlt} onChange={(e) => onChange({ ...value, alt: e.target.value })} className={cn(fieldClass, "h-10")} />
          </Field>
          {withCaption && (
            <Field label="Caption" htmlFor={`${id}-caption`}>
              <input id={`${id}-caption`} value={value.caption} maxLength={POST_LIMITS.imageCaption} onChange={(e) => onChange({ ...value, caption: e.target.value })} className={cn(fieldClass, "h-10")} placeholder="Optional" />
            </Field>
          )}
        </>
      )}
    </div>
  );
}

function ChipsInput({ id, values, onChange, suggestions, placeholder, max }: { id: string; values: string[]; onChange: (v: string[]) => void; suggestions?: string[]; placeholder: string; max: number }) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const parts = raw.split(",").map(normalizeTag).filter(Boolean);
    const next = [...values];
    for (const p of parts) if (next.length < max && !next.some((v) => v.toLowerCase() === p.toLowerCase())) next.push(p);
    onChange(next);
    setDraft("");
  };
  return (
    <div>
      {values.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {values.map((v) => (
            <li key={v} className="inline-flex items-center gap-1 rounded-full bg-primary-soft py-1 pl-3 pr-1.5 text-xs font-medium text-primary">
              {v}
              <button type="button" onClick={() => onChange(values.filter((x) => x !== v))} aria-label={`Remove ${v}`} className="rounded-full p-0.5 hover:bg-primary/15">
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          id={id}
          value={draft}
          list={suggestions ? `${id}-list` : undefined}
          disabled={values.length >= max}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(draft);
            }
          }}
          placeholder={values.length >= max ? `Maximum ${max}` : placeholder}
          className={cn(fieldClass, "h-10")}
        />
        <button type="button" onClick={() => add(draft)} disabled={!draft.trim()} className={cn(buttonStyles.outline, "shrink-0")}>
          Add
        </button>
      </div>
      {suggestions && (
        <datalist id={`${id}-list`}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
    </div>
  );
}

const statusTone: Record<string, string> = {
  published: "bg-success/12 text-success",
  scheduled: "bg-accent/12 text-accent",
  draft: "bg-surface-muted text-muted-foreground",
  private: "bg-warning/12 text-warning",
  trash: "bg-danger/10 text-danger",
};

export function PostEditor(props: PostEditorProps) {
  const router = useRouter();
  const { postId, authors, siteUrl, relatedOptions } = props;
  const [values, setValues] = useState<PostEditorValues>(props.initial);
  const [status, setStatus] = useState<PostStatus | null>(props.status);
  const [categories, setCategories] = useState(props.categories);
  const [snapshot, setSnapshot] = useState(() => JSON.stringify(props.initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(props.flash ? { tone: "success", text: props.flash } : null);
  const [pending, startTransition] = useTransition();
  const [busyIntent, setBusyIntent] = useState<Intent | "preview" | null>(null);
  const [seoTab, setSeoTab] = useState<"general" | "social" | "analysis">("general");
  const [galleryBusy, setGalleryBusy] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [related, setRelated] = useState("");
  const [date, setDateState] = useState(() => toLocalParts(props.initial.publishedAt).date);
  const [time, setTimeState] = useState(() => toLocalParts(props.initial.publishedAt).time);
  // Current time, refreshed every 30 s (decides between Publish and Schedule).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const dirty = JSON.stringify(values) !== snapshot;
  const set = <K extends keyof PostEditorValues>(key: K, value: PostEditorValues[K]) => setValues((v) => ({ ...v, [key]: value }));
  const setSeo = <K extends keyof PostEditorValues["seo"]>(key: K, value: PostEditorValues["seo"][K]) => setValues((v) => ({ ...v, seo: { ...v.seo, [key]: value } }));
  const fail = (text: string) => setNotice({ tone: "error", text });

  // The date/time inputs are in the editor's local time; the post stores an ISO (UTC) timestamp.
  const setPublishParts = (nextDate: string, nextTime: string) => {
    setDateState(nextDate);
    setTimeState(nextTime);
    setValues((v) => ({ ...v, publishedAt: fromLocalParts(nextDate, nextTime) }));
  };

  // Warn before leaving with unsaved changes (closing the tab, or clicking a link in the admin).
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);
  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      if (!dirtyRef.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const link = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      if (!window.confirm("You have unsaved changes. Leave this page without saving them?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  const slugPreview = values.slugTouched ? values.slug : slugify(values.title);
  const words = countWords(values.contentText);
  const seo = useMemo(
    () =>
      analyzeSeo({
        title: values.title,
        seoTitle: values.seo.title,
        seoDescription: values.seo.description,
        excerpt: values.excerpt,
        focusKeyword: values.seo.focusKeyword,
        slug: slugPreview,
        contentText: values.contentText,
        hasFeaturedImage: Boolean(values.featuredImage),
      }),
    [values.title, values.seo.title, values.seo.description, values.excerpt, values.seo.focusKeyword, slugPreview, values.contentText, values.featuredImage],
  );

  const scheduledInFuture = Boolean(values.publishedAt) && new Date(values.publishedAt).getTime() > now;
  const isLive = status === "published" || status === "scheduled";
  const primary: { intent: Intent; label: string } =
    values.visibility === "private"
      ? { intent: "private", label: status === "private" ? "Update" : "Save as private" }
      : isLive
        ? { intent: "update", label: scheduledInFuture && status === "published" ? "Reschedule" : "Update" }
        : scheduledInFuture
          ? { intent: "schedule", label: "Schedule" }
          : { intent: "publish", label: "Publish" };

  const payload = () =>
    JSON.stringify({
      ...values,
      slug: values.slugTouched ? values.slug : "",
      publishAt: values.publishedAt,
      formatUrl: values.formatUrl,
    });

  const save = (intent: Intent, after?: (id: string) => void) => {
    if (pending) return;
    setBusyIntent(after ? "preview" : intent);
    setNotice(null);
    startTransition(async () => {
      const result = await savePostAction(postId, intent, payload());
      setBusyIntent(null);
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        fail(result.error);
        const first = Object.keys(result.fieldErrors ?? {})[0];
        if (first) document.getElementById(`post-${first}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      setErrors({});
      const saved = { ...values, slug: result.slug, slugTouched: values.slugTouched || result.slug !== slugify(values.title) };
      setValues(saved);
      setSnapshot(JSON.stringify(saved));
      setStatus(result.status as PostStatus);
      setNotice({ tone: "success", text: result.message });
      if (after) after(result.id);
      if (!postId) router.replace(`/admin/posts/${result.id}/edit?saved=${encodeURIComponent(result.message)}`);
    });
  };

  const preview = () => {
    const open = (id: string) => window.open(`/admin/preview/posts/${id}`, "_blank", "noopener");
    // Drafts are saved first so the preview shows the latest text; live posts preview their saved version.
    if (!postId || ((status === "draft" || status === null) && dirty)) save("draft", open);
    else {
      if (dirty) setNotice({ tone: "error", text: "Preview shows the last saved version. Click Update to save your changes first." });
      open(postId);
    }
  };

  const addGallery = async (files: File[]) => {
    setGalleryBusy(true);
    try {
      for (const file of files.slice(0, POST_LIMITS.gallery - values.gallery.length)) {
        try {
          const image = await uploadImage(file);
          setValues((v) => ({ ...v, gallery: [...v.gallery, { url: image.url, width: image.width, height: image.height, alt: "", caption: "" }] }));
        } catch (error) {
          fail(error instanceof Error ? error.message : "Upload failed.");
        }
      }
    } finally {
      setGalleryBusy(false);
    }
  };
  const moveGallery = (index: number, delta: number) =>
    setValues((v) => {
      const gallery = [...v.gallery];
      const target = index + delta;
      if (target < 0 || target >= gallery.length) return v;
      [gallery[index], gallery[target]] = [gallery[target], gallery[index]];
      return { ...v, gallery };
    });

  const addCategory = () => {
    const name = newCategory.trim();
    if (!name) return;
    startTransition(async () => {
      const result = await createCategoryAction(name);
      if (!result.ok) return fail(result.error);
      setCategories((list) => (list.some((c) => c.slug === result.category.slug) ? list : [...list, result.category]));
      setValues((v) => (v.categories.includes(result.category.slug) ? v : { ...v, categories: [...v.categories, result.category.slug].slice(0, POST_LIMITS.categories) }));
      setNewCategory("");
    });
  };

  const titleForPreview = effectiveSeoTitle({ seoTitle: values.seo.title, title: values.title }) || "Your post title";
  const descriptionForPreview = effectiveSeoDescription({ seoDescription: values.seo.description, excerpt: values.excerpt }) || "Add a meta description to control the text Google shows under your title.";
  const host = siteUrl.replace(/^https?:\/\//, "");

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-6">
        {/* Title, permalink, excerpt */}
        <Section title="Post" id="post-basics">
          <Field label="Title" htmlFor="post-title" error={errors.title} counter={`${values.title.length}/${POST_LIMITS.title}`}>
            <input id="post-title" value={values.title} maxLength={POST_LIMITS.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. 7 Ways AI Can Answer Your Customers Faster" className={cn(fieldClass, "h-12 text-lg font-semibold", errors.title && "border-danger")} />
          </Field>
          <Field
            label="Permalink"
            htmlFor="post-slug"
            error={errors.slug}
            hint={
              <>
                {siteUrl}
                {postPath(slugPreview || "your-post-url")} · lowercase letters, numbers and hyphens.
              </>
            }
          >
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className={cn("flex min-w-0 flex-1 items-center overflow-hidden rounded-xl border bg-surface", errors.slug ? "border-danger" : "border-border-strong")}>
                <span className="hidden shrink-0 border-r border-border bg-surface-muted px-3 py-2.5 text-sm text-muted-foreground sm:block">/blog/</span>
                <input
                  id="post-slug"
                  value={slugPreview}
                  maxLength={POST_LIMITS.slug}
                  onChange={(e) => setValues((v) => ({ ...v, slug: e.target.value.toLowerCase().replace(/\s+/g, "-"), slugTouched: true }))}
                  className="h-10 min-w-0 flex-1 bg-transparent px-3 font-mono text-sm text-foreground outline-none"
                />
              </div>
              {values.slugTouched && (
                <button type="button" onClick={() => setValues((v) => ({ ...v, slug: "", slugTouched: false }))} className={cn(buttonStyles.outline, "shrink-0")}>
                  Generate from title
                </button>
              )}
            </div>
          </Field>
          <Field label="Excerpt" htmlFor="post-excerpt" error={errors.excerpt} counter={`${values.excerpt.length}/${POST_LIMITS.excerpt}`} hint="A short summary shown on blog cards and used as the meta description if you don't write one.">
            <textarea id="post-excerpt" rows={3} value={values.excerpt} maxLength={POST_LIMITS.excerpt} onChange={(e) => set("excerpt", e.target.value)} className={cn(fieldClass, "py-3")} />
          </Field>
        </Section>

        {/* Content */}
        <Section title="Content" description={words > 0 ? `${words.toLocaleString("en-US")} ${words === 1 ? "word" : "words"} · about ${readingTimeFromText(values.contentText)} min read` : "Start writing below. Word count and reading time appear as you type."} id="post-content-section">
          <RichTextEditor id="post-content" initialContent={values.content} invalid={Boolean(errors.content)} onError={fail} onChange={(content, contentText) => setValues((v) => ({ ...v, content, contentText }))} />
          {errors.content && (
            <p role="alert" className="text-sm text-danger">
              {errors.content}
            </p>
          )}
        </Section>

        {/* Gallery */}
        <Section title="Gallery" description="Extra images shown as a gallery under the article (or at the top for the Gallery format)." id="post-gallery">
          {errors.gallery && (
            <p role="alert" className="text-sm text-danger">
              {errors.gallery}
            </p>
          )}
          {values.gallery.length > 0 && (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {values.gallery.map((image, index) => (
                <li key={image.url + index} className="space-y-2 rounded-xl border border-border p-2.5">
                  <div className="relative aspect-video overflow-hidden rounded-lg bg-surface-muted">
                    <Thumb src={image.url} alt={image.alt || `Gallery image ${index + 1}`} />
                  </div>
                  <input aria-label={`Alt text for image ${index + 1}`} value={image.alt} maxLength={POST_LIMITS.imageAlt} placeholder="Alt text" onChange={(e) => setValues((v) => ({ ...v, gallery: v.gallery.map((g, i) => (i === index ? { ...g, alt: e.target.value } : g)) }))} className={cn(fieldClass, "h-9 text-xs")} />
                  <input aria-label={`Caption for image ${index + 1}`} value={image.caption} maxLength={POST_LIMITS.imageCaption} placeholder="Caption (optional)" onChange={(e) => setValues((v) => ({ ...v, gallery: v.gallery.map((g, i) => (i === index ? { ...g, caption: e.target.value } : g)) }))} className={cn(fieldClass, "h-9 text-xs")} />
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => moveGallery(index, -1)} disabled={index === 0} aria-label={`Move image ${index + 1} earlier`} className={cn(buttonStyles.outline, "h-8 px-2")}>
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => moveGallery(index, 1)} disabled={index === values.gallery.length - 1} aria-label={`Move image ${index + 1} later`} className={cn(buttonStyles.outline, "h-8 px-2")}>
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => setValues((v) => ({ ...v, gallery: v.gallery.filter((_, i) => i !== index) }))} aria-label={`Remove image ${index + 1}`} className={cn(buttonStyles.danger, "ml-auto h-8 px-2")}>
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <UploadButton id="post-gallery-file" label={values.gallery.length ? "Add more images" : "Upload images"} multiple onFiles={addGallery} busy={galleryBusy} />
          <p className="text-xs text-muted-foreground">You can select several images at once. Large photos are resized automatically before upload.</p>
        </Section>

        {/* SEO */}
        <Section title="SEO" description="How this post appears in Google and when it's shared." id="post-seo">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex gap-1 rounded-xl border border-border bg-surface-muted/60 p-1" role="tablist" aria-label="SEO settings">
              {(["general", "social", "analysis"] as const).map((tab) => (
                <button key={tab} type="button" role="tab" aria-selected={seoTab === tab} onClick={() => setSeoTab(tab)} className={cn("rounded-lg px-3 py-1.5 text-sm font-medium capitalize", seoTab === tab ? "bg-surface text-foreground shadow-soft" : "text-muted-foreground hover:text-foreground")}>
                  {tab}
                </button>
              ))}
            </div>
            <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", seo.score >= 75 ? "bg-success/12 text-success" : seo.score >= 45 ? "bg-warning/12 text-warning" : "bg-danger/10 text-danger")}>SEO score {seo.score}/100</span>
          </div>

          {seoTab === "general" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-surface-muted/40 p-4" aria-label="Google search preview">
                <p className="text-xs text-muted-foreground">Google preview</p>
                <p className="mt-2 truncate text-xs text-[#4d5156] dark:text-muted-foreground">
                  {host} › blog › {slugPreview || "your-post-url"}
                </p>
                <p className="mt-0.5 line-clamp-1 text-lg leading-snug text-[#1a0dab] dark:text-[#8ab4f8]">{titleForPreview.length > 62 ? `${titleForPreview.slice(0, 60)}…` : titleForPreview}</p>
                <p className="mt-1 line-clamp-2 text-sm text-[#4d5156] dark:text-muted-foreground">{descriptionForPreview.length > 162 ? `${descriptionForPreview.slice(0, 160)}…` : descriptionForPreview}</p>
              </div>
              <Field label="SEO title" htmlFor="post-seoTitle" counter={`${values.seo.title.length || values.title.length}/60`} hint="Leave empty to use the post title.">
                <input id="post-seoTitle" value={values.seo.title} maxLength={POST_LIMITS.seoTitle} onChange={(e) => setSeo("title", e.target.value)} placeholder={values.title} className={cn(fieldClass, "h-10")} />
              </Field>
              <Field label="Meta description" htmlFor="post-seoDescription" counter={`${effectiveSeoDescription({ seoDescription: values.seo.description, excerpt: values.excerpt }).length}/160`} hint="Leave empty to use the excerpt.">
                <textarea id="post-seoDescription" rows={3} value={values.seo.description} maxLength={POST_LIMITS.seoDescription} onChange={(e) => setSeo("description", e.target.value)} placeholder={values.excerpt} className={cn(fieldClass, "py-3")} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Focus keyword" htmlFor="post-focusKeyword" hint="The main phrase this post should rank for.">
                  <input id="post-focusKeyword" value={values.seo.focusKeyword} maxLength={POST_LIMITS.focusKeyword} onChange={(e) => setSeo("focusKeyword", e.target.value)} placeholder="e.g. ai lead response" className={cn(fieldClass, "h-10")} />
                </Field>
                <Field label="SEO slug" htmlFor="post-seoSlug" hint="Same as the permalink above.">
                  <input id="post-seoSlug" value={slugPreview} readOnly className={cn(fieldClass, "h-10 bg-surface-muted/60 font-mono text-sm")} />
                </Field>
              </div>
              <Field label="Additional focus keywords" htmlFor="post-additionalKeywords">
                <ChipsInput id="post-additionalKeywords" values={values.seo.additionalKeywords} onChange={(v) => setSeo("additionalKeywords", v)} placeholder="Type a keyword and press Enter" max={POST_LIMITS.additionalKeywords} />
              </Field>
              <Field label="Canonical URL" htmlFor="post-canonicalUrl" error={errors.canonicalUrl} hint="Only if this article was first published elsewhere. Leave empty to use this page's own URL.">
                <input id="post-canonicalUrl" value={values.seo.canonicalUrl} maxLength={POST_LIMITS.url} onChange={(e) => setSeo("canonicalUrl", e.target.value)} placeholder="https://" className={cn(fieldClass, "h-10", errors.canonicalUrl && "border-danger")} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Toggle id="post-robotsIndex" label="Allow search engines to index" description="Off = noindex (hidden from Google)." checked={values.seo.robotsIndex} onChange={(v) => setSeo("robotsIndex", v)} />
                <Toggle id="post-robotsFollow" label="Allow search engines to follow links" description="Off = nofollow." checked={values.seo.robotsFollow} onChange={(v) => setSeo("robotsFollow", v)} />
              </div>
            </div>
          )}

          {seoTab === "social" && (
            <div className="space-y-5">
              <p className="text-xs text-muted-foreground">Used when the post is shared on Facebook, LinkedIn, WhatsApp or X. Empty fields fall back to the SEO title, description and featured image.</p>
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold text-foreground">Open Graph (Facebook, LinkedIn, WhatsApp)</h3>
                  <Field label="Title" htmlFor="post-ogTitle">
                    <input id="post-ogTitle" value={values.seo.ogTitle} maxLength={POST_LIMITS.seoTitle} onChange={(e) => setSeo("ogTitle", e.target.value)} placeholder={titleForPreview} className={cn(fieldClass, "h-10")} />
                  </Field>
                  <Field label="Description" htmlFor="post-ogDescription">
                    <textarea id="post-ogDescription" rows={2} value={values.seo.ogDescription} maxLength={POST_LIMITS.seoDescription} onChange={(e) => setSeo("ogDescription", e.target.value)} className={cn(fieldClass, "py-2.5")} />
                  </Field>
                  <Field label="Image" htmlFor="post-ogImage-file" error={errors.ogImage}>
                    <ImageField id="post-ogImage" label="Open Graph image" withCaption={false} value={values.seo.ogImage ? { url: values.seo.ogImage, alt: "", caption: "", width: null, height: null } : null} onChange={(v) => setSeo("ogImage", v?.url ?? "")} onError={fail} />
                  </Field>
                </div>
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold text-foreground">X / Twitter card</h3>
                  <Field label="Title" htmlFor="post-twitterTitle">
                    <input id="post-twitterTitle" value={values.seo.twitterTitle} maxLength={POST_LIMITS.seoTitle} onChange={(e) => setSeo("twitterTitle", e.target.value)} placeholder={titleForPreview} className={cn(fieldClass, "h-10")} />
                  </Field>
                  <Field label="Description" htmlFor="post-twitterDescription">
                    <textarea id="post-twitterDescription" rows={2} value={values.seo.twitterDescription} maxLength={POST_LIMITS.seoDescription} onChange={(e) => setSeo("twitterDescription", e.target.value)} className={cn(fieldClass, "py-2.5")} />
                  </Field>
                  <Field label="Image" htmlFor="post-twitterImage-file" error={errors.twitterImage}>
                    <ImageField id="post-twitterImage" label="X card image" withCaption={false} value={values.seo.twitterImage ? { url: values.seo.twitterImage, alt: "", caption: "", width: null, height: null } : null} onChange={(v) => setSeo("twitterImage", v?.url ?? "")} onError={fail} />
                  </Field>
                </div>
              </div>
            </div>
          )}

          {seoTab === "analysis" && (
            <ul className="space-y-2.5">
              {seo.checks.map((check) => (
                <li key={check.id} className="flex gap-3 rounded-xl border border-border p-3">
                  <span className={cn("mt-1 h-2.5 w-2.5 shrink-0 rounded-full", check.status === "good" ? "bg-success" : check.status === "warn" ? "bg-warning" : "bg-danger")} aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-medium text-foreground">
                      {check.label} <span className="sr-only">({check.status === "good" ? "good" : check.status === "warn" ? "could be better" : "needs work"})</span>
                    </span>
                    <span className="block text-xs text-muted-foreground">{check.hint}</span>
                  </span>
                </li>
              ))}
              <li className="text-xs text-muted-foreground">These checks are guidance for writing a clear, findable article. They don&apos;t guarantee rankings.</li>
            </ul>
          )}
        </Section>

        {/* Format, discussion, related, notes */}
        <Section title="More options" id="post-more">
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-foreground">Post format</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {POST_FORMATS.map((format) => (
                <label key={format.value} className={cn("cursor-pointer rounded-xl border p-3 text-sm transition-colors", values.postFormat === format.value ? "border-primary bg-primary-soft" : "border-border hover:border-primary/40")}>
                  <input type="radio" name="postFormat" value={format.value} checked={values.postFormat === format.value} onChange={() => set("postFormat", format.value)} className="sr-only" />
                  <span className="block font-medium text-foreground">{format.label}</span>
                  <span className="block text-xs text-muted-foreground">{format.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {(values.postFormat === "video" || values.postFormat === "link") && (
            <Field label={values.postFormat === "video" ? "Video link (YouTube or Vimeo)" : "Link"} htmlFor="post-formatUrl" error={errors.formatUrl}>
              <input id="post-formatUrl" value={values.formatUrl} maxLength={POST_LIMITS.url} onChange={(e) => set("formatUrl", e.target.value)} placeholder="https://" className={cn(fieldClass, "h-10", errors.formatUrl && "border-danger")} />
            </Field>
          )}
          <fieldset className="space-y-3">
            <legend className="mb-1 text-sm font-medium text-foreground">Discussion</legend>
            <Toggle id="post-allowComments" label="Allow comments" description="Saved for when comments are added to the website (there is no comment system yet)." checked={values.allowComments} onChange={(v) => set("allowComments", v)} />
            <Toggle id="post-allowTrackbacks" label="Allow trackbacks and pingbacks" description="Saved for the future; not active on this website." checked={values.allowTrackbacks} onChange={(v) => set("allowTrackbacks", v)} />
          </fieldset>
          <Field label="Related posts" htmlFor="post-related" hint={`Up to ${POST_LIMITS.related}. Shown under the article; if empty, related posts are picked automatically.`}>
            {values.relatedSlugs.length > 0 && (
              <ul className="mb-2 space-y-1.5">
                {values.relatedSlugs.map((slug) => (
                  <li key={slug} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                    <span className="truncate">{relatedOptions.find((o) => o.slug === slug)?.title ?? slug}</span>
                    <button type="button" onClick={() => set("relatedSlugs", values.relatedSlugs.filter((s) => s !== slug))} aria-label="Remove related post" className="rounded p-1 text-muted-foreground hover:text-danger">
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <select id="post-related" value={related} onChange={(e) => setRelated(e.target.value)} disabled={values.relatedSlugs.length >= POST_LIMITS.related} className={cn(fieldClass, "h-10")}>
                <option value="">Choose an article…</option>
                {relatedOptions
                  .filter((o) => !values.relatedSlugs.includes(o.slug))
                  .map((o) => (
                    <option key={o.slug} value={o.slug}>
                      {o.title}
                    </option>
                  ))}
              </select>
              <button type="button" disabled={!related} onClick={() => (set("relatedSlugs", [...values.relatedSlugs, related].slice(0, POST_LIMITS.related)), setRelated(""))} className={cn(buttonStyles.outline, "shrink-0")}>
                Add
              </button>
            </div>
          </Field>
          <Field label="Internal notes" htmlFor="post-internalNotes" counter={`${values.internalNotes.length}/${POST_LIMITS.internalNotes}`} hint="Only visible in the admin — never on the website.">
            <textarea id="post-internalNotes" rows={3} value={values.internalNotes} maxLength={POST_LIMITS.internalNotes} onChange={(e) => set("internalNotes", e.target.value)} className={cn(fieldClass, "py-3")} placeholder="e.g. Waiting for final screenshots from the client." />
          </Field>
        </Section>
      </div>

      {/* Sidebar */}
      <aside className="space-y-6 xl:sticky xl:top-24 xl:max-h-[calc(100vh-7rem)] xl:overflow-y-auto xl:pb-2">
        <Section title="Publish" id="post-publish">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Status</span>
            <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", statusTone[status ?? "draft"])}>{status ? statusLabel(status) : "Not saved yet"}</span>
          </div>
          {dirty && <p className="text-xs font-medium text-warning">You have unsaved changes.</p>}
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-foreground">Visibility</legend>
            <div className="flex gap-2">
              {(["public", "private"] as const).map((v) => (
                <label key={v} className={cn("flex flex-1 cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-sm font-medium", values.visibility === v ? "border-primary bg-primary-soft text-primary" : "border-border text-muted-foreground")}>
                  <input type="radio" name="visibility" value={v} checked={values.visibility === v} onChange={() => set("visibility", v)} className="sr-only" />
                  {v === "public" ? "Public" : "Private"}
                </label>
              ))}
            </div>
            {values.visibility === "private" && <p className="mt-1.5 text-xs text-muted-foreground">Private posts are only visible in the admin.</p>}
          </fieldset>
          <Field label="Author" htmlFor="post-author">
            <select id="post-author" value={values.authorId} onChange={(e) => set("authorId", e.target.value)} className={cn(fieldClass, "h-10")}>
              {authors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Publish date & time" htmlFor="post-publishAt" error={errors.publishAt} hint={scheduledInFuture ? "In the future: the post will go live automatically at this time." : "Leave empty to publish immediately. Times are in your computer's time zone."}>
            <div className="grid grid-cols-[1fr_7rem] gap-2">
              <input id="post-publishAt" type="date" value={date} onChange={(e) => setPublishParts(e.target.value, time)} className={cn(fieldClass, "h-10", errors.publishAt && "border-danger")} />
              <input aria-label="Publish time" type="time" value={time} onChange={(e) => setPublishParts(date, e.target.value)} className={cn(fieldClass, "h-10")} />
            </div>
            {date && (
              <button type="button" onClick={() => setPublishParts("", "")} className="mt-1 text-xs font-medium text-primary hover:underline">
                Clear date (publish now)
              </button>
            )}
          </Field>

          {notice && (
            <p role={notice.tone === "error" ? "alert" : "status"} className={cn("rounded-xl px-3 py-2 text-sm", notice.tone === "error" ? "bg-danger/10 text-danger" : "bg-success/10 text-success")}>
              {notice.text}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => save("draft")} disabled={pending} className={buttonStyles.outline}>
              {busyIntent === "draft" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
              {isLive ? "Switch to draft" : "Save draft"}
            </button>
            <button type="button" onClick={preview} disabled={pending} className={buttonStyles.outline}>
              {busyIntent === "preview" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              Preview
            </button>
          </div>
          <button type="button" onClick={() => save(primary.intent)} disabled={pending} className={cn(buttonStyles.primary, "h-11 w-full")}>
            {busyIntent === primary.intent ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
            {primary.label}
          </button>
          {postId && status === "published" && (
            <Link href={postPath(values.slug)} target="_blank" className="flex items-center justify-center gap-1.5 text-sm font-medium text-primary hover:underline">
              View published post <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          <dl className="space-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
            <div className="flex justify-between">
              <dt>Reading time</dt>
              <dd>{words > 0 ? `${readingTimeFromText(values.contentText)} min` : "—"}</dd>
            </div>
            {props.createdAt && (
              <div className="flex justify-between">
                <dt>Created</dt>
                <dd>{new Date(props.createdAt).toLocaleString()}</dd>
              </div>
            )}
            {props.updatedAt && (
              <div className="flex justify-between">
                <dt>Last modified</dt>
                <dd>{new Date(props.updatedAt).toLocaleString()}</dd>
              </div>
            )}
          </dl>
        </Section>

        <Section title="Featured image" id="post-featuredImage">
          {errors.featuredImage && (
            <p role="alert" className="text-sm text-danger">
              {errors.featuredImage}
            </p>
          )}
          <ImageField id="post-featured" label="Featured image" value={values.featuredImage} onChange={(v) => set("featuredImage", v)} onError={fail} />
          <Toggle id="post-isFeatured" label="Featured post" description="Highlight this post at the top of the blog." checked={values.isFeatured} onChange={(v) => set("isFeatured", v)} />
        </Section>

        <Section title="Categories" id="post-categories">
          {errors.categories && (
            <p role="alert" className="text-sm text-danger">
              {errors.categories}
            </p>
          )}
          <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {categories.map((c) => (
              <li key={c.slug}>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={values.categories.includes(c.slug)}
                    disabled={!values.categories.includes(c.slug) && values.categories.length >= POST_LIMITS.categories}
                    onChange={(e) => set("categories", e.target.checked ? [...values.categories, c.slug] : values.categories.filter((s) => s !== c.slug))}
                    className="h-4 w-4 accent-[var(--color-primary)]"
                  />
                  {c.name}
                </label>
              </li>
            ))}
          </ul>
          <div className="flex gap-2 border-t border-border pt-3">
            <input aria-label="New category name" value={newCategory} maxLength={POST_LIMITS.categoryName} onChange={(e) => setNewCategory(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCategory())} placeholder="New category" className={cn(fieldClass, "h-9")} />
            <button type="button" onClick={addCategory} disabled={!newCategory.trim() || pending} className={cn(buttonStyles.outline, "h-9 shrink-0 px-3")}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Add
            </button>
          </div>
        </Section>

        <Section title="Tags" id="post-tags">
          {errors.tags && (
            <p role="alert" className="text-sm text-danger">
              {errors.tags}
            </p>
          )}
          <ChipsInput id="post-tag-input" values={values.tags} onChange={(v) => set("tags", v)} suggestions={props.tagSuggestions} placeholder="Add a tag and press Enter" max={POST_LIMITS.tags} />
        </Section>
      </aside>
    </div>
  );
}
