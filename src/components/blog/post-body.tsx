import Image from "next/image";
import type { ReactNode } from "react";
import { headingAnchors, sanitizePostContent, type PostDoc, type PostMark, type PostNode } from "@/lib/post-content";

/**
 * Renders an admin-written post body (editor JSON) as React elements.
 * The document is sanitised again here, and no HTML string is ever injected,
 * so even a tampered database record can't run scripts on the site.
 */

function applyMarks(text: ReactNode, marks: PostMark[] | undefined, key: string): ReactNode {
  if (!marks) return text;
  return marks.reduce<ReactNode>((child, mark, i) => {
    const k = `${key}-${i}`;
    switch (mark.type) {
      case "bold":
        return <strong key={k}>{child}</strong>;
      case "italic":
        return <em key={k}>{child}</em>;
      case "underline":
        return <u key={k}>{child}</u>;
      case "strike":
        return <s key={k}>{child}</s>;
      case "code":
        return <code key={k}>{child}</code>;
      case "link": {
        const external = /^https?:/i.test(mark.attrs?.href ?? "");
        return (
          <a key={k} href={mark.attrs?.href} {...(external && { target: "_blank", rel: "noopener noreferrer" })}>
            {child}
          </a>
        );
      }
      default:
        return child;
    }
  }, text);
}

function Figure({ attrs }: { attrs: Record<string, unknown> }) {
  const src = String(attrs.src);
  const alt = typeof attrs.alt === "string" ? attrs.alt : "";
  const caption = typeof attrs.caption === "string" ? attrs.caption : "";
  const width = typeof attrs.width === "number" ? attrs.width : null;
  const height = typeof attrs.height === "number" ? attrs.height : null;
  const local = src.startsWith("/");
  return (
    <figure className="my-8">
      {width && height && local ? (
        <Image src={src} alt={alt} width={width} height={height} sizes="(min-width: 1024px) 768px, 100vw" className="h-auto w-full rounded-2xl border border-border" />
      ) : (
        // Size unknown or an external https image: a plain, lazy-loaded image.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} loading="lazy" decoding="async" className="h-auto w-full rounded-2xl border border-border" />
      )}
      {caption && <figcaption className="mt-2 text-center text-sm text-muted-foreground">{caption}</figcaption>}
    </figure>
  );
}

export function PostBody({ content }: { content: PostDoc }) {
  const doc = sanitizePostContent(content) ?? { type: "doc", content: [] };
  const anchors = headingAnchors(doc);
  let headingIndex = 0;

  const render = (node: PostNode, key: string): ReactNode => {
    const children = () => node.content?.map((child, i) => render(child, `${key}.${i}`));
    switch (node.type) {
      case "text":
        return applyMarks(node.text, node.marks, key);
      case "paragraph":
        return <p key={key}>{children()}</p>;
      case "heading": {
        const anchor = anchors[headingIndex++];
        const level = Number(node.attrs?.level);
        const Tag = level === 3 ? "h3" : level === 4 ? "h4" : "h2";
        return (
          <Tag key={key} id={anchor?.id} className="scroll-mt-28">
            {children()}
          </Tag>
        );
      }
      case "bulletList":
        return <ul key={key}>{children()}</ul>;
      case "orderedList":
        return (
          <ol key={key} start={typeof node.attrs?.start === "number" ? node.attrs.start : undefined}>
            {children()}
          </ol>
        );
      case "listItem":
        return <li key={key}>{children()}</li>;
      case "blockquote":
        return <blockquote key={key}>{children()}</blockquote>;
      case "codeBlock":
        return (
          <figure key={key}>
            {typeof node.attrs?.language === "string" && <figcaption className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{node.attrs.language}</figcaption>}
            <pre>
              <code>{node.content?.map((c) => c.text ?? "").join("")}</code>
            </pre>
          </figure>
        );
      case "horizontalRule":
        return <hr key={key} />;
      case "hardBreak":
        return <br key={key} />;
      case "figure":
        return <Figure key={key} attrs={node.attrs ?? {}} />;
      case "table":
        return (
          <div key={key} className="my-6 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <tbody>{children()}</tbody>
            </table>
          </div>
        );
      case "tableRow":
        return <tr key={key}>{children()}</tr>;
      case "tableHeader":
        return (
          <th key={key} colSpan={Number(node.attrs?.colspan) || 1} rowSpan={Number(node.attrs?.rowspan) || 1} className="border border-border bg-surface-muted px-3 py-2 text-left font-semibold">
            {children()}
          </th>
        );
      case "tableCell":
        return (
          <td key={key} colSpan={Number(node.attrs?.colspan) || 1} rowSpan={Number(node.attrs?.rowspan) || 1} className="border border-border px-3 py-2 align-top">
            {children()}
          </td>
        );
      default:
        return null;
    }
  };

  return <div className="prose-content post-body">{doc.content.map((node, i) => render(node, String(i)))}</div>;
}

/** Table-of-contents entries for a post (its H2 headings). */
export function postTableOfContents(content: PostDoc): { id: string; heading: string }[] {
  const doc = sanitizePostContent(content);
  return doc ? headingAnchors(doc).filter((h) => h.level === 2).map(({ id, heading }) => ({ id, heading })) : [];
}
