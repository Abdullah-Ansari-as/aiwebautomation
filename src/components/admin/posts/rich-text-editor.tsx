"use client";

import { Node, mergeAttributes } from "@tiptap/core";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  Bold,
  Code,
  Code2,
  Heading2,
  Heading3,
  Heading4,
  ImagePlus,
  Italic,
  Link2,
  Link2Off,
  List,
  ListOrdered,
  Loader2,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  Strikethrough,
  Table as TableIcon,
  Underline,
  Undo2,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { safeHref, type PostDoc } from "@/lib/post-content";
import { IMAGE_UPLOAD } from "@/lib/post-options";
import { cn } from "@/lib/utils";
import { uploadImage } from "./upload-image";

/** Image with alt text and caption, stored as one block: <figure><img><figcaption>. */
const Figure = Node.create({
  name: "figure",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return { src: { default: null }, alt: { default: "" }, caption: { default: "" }, width: { default: null }, height: { default: null } };
  },
  parseHTML() {
    return [
      {
        tag: "figure",
        getAttrs: (element) => {
          const img = (element as HTMLElement).querySelector("img");
          if (!img) return false;
          return { src: img.getAttribute("src"), alt: img.getAttribute("alt") ?? "", caption: (element as HTMLElement).querySelector("figcaption")?.textContent ?? "" };
        },
      },
      { tag: "img[src]", getAttrs: (element) => ({ src: (element as HTMLElement).getAttribute("src"), alt: (element as HTMLElement).getAttribute("alt") ?? "" }) },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    const { src, alt, caption } = HTMLAttributes as { src: string; alt: string; caption: string };
    return ["figure", mergeAttributes({ class: "editor-figure" }), ["img", { src, alt }], ["figcaption", {}, caption || ""]];
  },
});

function ToolButton({ label, active, disabled, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
        active && "bg-primary-soft text-primary hover:bg-primary-soft hover:text-primary",
      )}
    >
      {children}
    </button>
  );
}

const Divider = () => <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />;

function Toolbar({ editor, onImageError }: { editor: Editor; onImageError: (message: string) => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      h4: e.isActive("heading", { level: 4 }),
      paragraph: e.isActive("paragraph"),
      bulletList: e.isActive("bulletList"),
      orderedList: e.isActive("orderedList"),
      blockquote: e.isActive("blockquote"),
      codeBlock: e.isActive("codeBlock"),
      link: e.isActive("link"),
      table: e.isActive("table"),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();

  const setLink = () => {
    const previous = (editor.getAttributes("link").href as string | undefined) ?? "";
    const input = window.prompt("Link address (https://…, /page, mailto:…)", previous || "https://");
    if (input === null) return;
    if (!input.trim()) {
      chain().extendMarkRange("link").unsetLink().run();
      return;
    }
    const href = safeHref(input);
    if (!href) {
      onImageError("That link isn't allowed. Use an address starting with https://, /, mailto: or tel:.");
      return;
    }
    chain().extendMarkRange("link").setLink({ href }).run();
  };

  const onFiles = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const image = await uploadImage(file);
      chain().insertContent({ type: "figure", attrs: { src: image.url, alt: "", caption: "", width: image.width, height: image.height } }).run();
    } catch (error) {
      onImageError(error instanceof Error ? error.message : "The image couldn't be uploaded.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  return (
    <div className="sticky top-16 z-10 flex flex-wrap items-center gap-0.5 border-b border-border bg-surface/95 px-2 py-1.5 backdrop-blur lg:top-[4.5rem]" role="toolbar" aria-label="Formatting">
      <ToolButton label="Undo" disabled={!state.canUndo} onClick={() => chain().undo().run()}>
        <Undo2 className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Redo" disabled={!state.canRedo} onClick={() => chain().redo().run()}>
        <Redo2 className="h-4 w-4" />
      </ToolButton>
      <Divider />
      <ToolButton label="Paragraph" active={state.paragraph} onClick={() => chain().setParagraph().run()}>
        <Pilcrow className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Heading 2" active={state.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
        <Heading2 className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Heading 3" active={state.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
        <Heading3 className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Heading 4" active={state.h4} onClick={() => chain().toggleHeading({ level: 4 }).run()}>
        <Heading4 className="h-4 w-4" />
      </ToolButton>
      <Divider />
      <ToolButton label="Bold" active={state.bold} onClick={() => chain().toggleBold().run()}>
        <Bold className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Italic" active={state.italic} onClick={() => chain().toggleItalic().run()}>
        <Italic className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Underline" active={state.underline} onClick={() => chain().toggleUnderline().run()}>
        <Underline className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Strikethrough" active={state.strike} onClick={() => chain().toggleStrike().run()}>
        <Strikethrough className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Inline code" active={state.code} onClick={() => chain().toggleCode().run()}>
        <Code className="h-4 w-4" />
      </ToolButton>
      <Divider />
      <ToolButton label="Bulleted list" active={state.bulletList} onClick={() => chain().toggleBulletList().run()}>
        <List className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Numbered list" active={state.orderedList} onClick={() => chain().toggleOrderedList().run()}>
        <ListOrdered className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Quote" active={state.blockquote} onClick={() => chain().toggleBlockquote().run()}>
        <Quote className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Code block" active={state.codeBlock} onClick={() => chain().toggleCodeBlock().run()}>
        <Code2 className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Divider line" onClick={() => chain().setHorizontalRule().run()}>
        <Minus className="h-4 w-4" />
      </ToolButton>
      <Divider />
      <ToolButton label="Add or edit link" active={state.link} onClick={setLink}>
        <Link2 className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Remove link" disabled={!state.link} onClick={() => chain().extendMarkRange("link").unsetLink().run()}>
        <Link2Off className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Insert image" disabled={uploading} onClick={() => fileInput.current?.click()}>
        {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
      </ToolButton>
      <input ref={fileInput} type="file" accept={IMAGE_UPLOAD.accept} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => onFiles(e.target.files)} />
      <ToolButton label="Insert table" active={state.table} onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>
        <TableIcon className="h-4 w-4" />
      </ToolButton>
      {state.table && (
        <span className="ml-1 flex flex-wrap items-center gap-1 text-xs">
          {[
            ["+ Row", () => chain().addRowAfter().run()],
            ["+ Column", () => chain().addColumnAfter().run()],
            ["− Row", () => chain().deleteRow().run()],
            ["− Column", () => chain().deleteColumn().run()],
            ["Delete table", () => chain().deleteTable().run()],
          ].map(([label, run]) => (
            <button key={label as string} type="button" onMouseDown={(e) => e.preventDefault()} onClick={run as () => void} className="rounded-md border border-border px-2 py-1 font-medium text-muted-foreground hover:text-foreground">
              {label as string}
            </button>
          ))}
        </span>
      )}
    </div>
  );
}

/** Edits alt text and caption of the selected image. */
function FigurePanel({ editor }: { editor: Editor }) {
  const figure = useEditorState({
    editor,
    selector: ({ editor: e }) => (e.isActive("figure") ? (e.getAttributes("figure") as { src: string; alt: string; caption: string }) : null),
  });
  if (!figure) return null;
  const update = (attrs: Partial<{ alt: string; caption: string }>) => editor.chain().updateAttributes("figure", attrs).run();
  return (
    <div className="grid gap-3 border-t border-border bg-surface-muted/50 p-3 sm:grid-cols-2" aria-label="Selected image">
      <label className="block text-xs font-medium text-foreground">
        Alt text (describes the image for screen readers and Google)
        <input value={figure.alt} maxLength={300} onChange={(e) => update({ alt: e.target.value })} className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm" placeholder="e.g. Plumber fixing a kitchen sink" />
      </label>
      <label className="block text-xs font-medium text-foreground">
        Caption (shown under the image)
        <input value={figure.caption} maxLength={300} onChange={(e) => update({ caption: e.target.value })} className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm" placeholder="Optional" />
      </label>
    </div>
  );
}

export default function RichTextEditor({
  initialContent,
  onChange,
  onError,
  invalid,
  id,
}: {
  initialContent: PostDoc;
  onChange: (doc: PostDoc, text: string) => void;
  onError: (message: string) => void;
  invalid?: boolean;
  id: string;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: { openOnClick: false, autolink: true, defaultProtocol: "https", protocols: ["http", "https", "mailto", "tel"], HTMLAttributes: { rel: "noopener noreferrer nofollow", target: null } },
      }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Figure,
      Placeholder.configure({ placeholder: "Start writing your article… Use the toolbar for headings, lists, links, images and tables." }),
      CharacterCount,
    ],
    content: initialContent,
    editorProps: {
      attributes: { id, class: "prose-content post-editor-content min-h-[22rem] px-5 py-4 focus:outline-none", "aria-label": "Article content", role: "textbox", "aria-multiline": "true" },
    },
    onUpdate: ({ editor: e }) => onChange(e.getJSON() as PostDoc, e.getText({ blockSeparator: "\n" })),
  });

  return (
    // overflow-clip (not overflow-hidden) so the sticky toolbar sticks to the page instead of being pushed down inside this box.
    <div className={cn("overflow-clip rounded-xl border bg-surface", invalid ? "border-danger" : "border-border-strong")}>
      {editor ? (
        <>
          <Toolbar editor={editor} onImageError={onError} />
          <FigurePanel editor={editor} />
          <EditorContent editor={editor} />
        </>
      ) : (
        <div className="flex min-h-[26rem] items-center justify-center text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> Loading editor…
        </div>
      )}
    </div>
  );
}
