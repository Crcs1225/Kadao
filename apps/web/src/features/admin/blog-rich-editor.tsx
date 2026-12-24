"use client";

import { api } from "@kadao/backend/api";
import { BLOG_LIMITS, blogImageIds, safeBlogHref } from "@kadao/core";
import Image from "@tiptap/extension-image";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useAction as useConvexAction } from "convex/react";
import { Bold, Heading2, Heading3, ImagePlus, Link2, List, ListOrdered, Redo2, Undo2 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/console-ui";
import { Input } from "@/components/ui/input";
import type { BlogImage } from "@/features/blog/blog-body";
import { errorText } from "@/lib/errors";
import { preparePhoto } from "@/lib/photo";

import { bodyToDoc, docToBody } from "./blog-doc";

const PHOTO_TYPES = "image/jpeg,image/png,image/webp";

/** A photo in the text: block-level, remembering the stored file's id (the link is only for showing it here). */
const BlogPhoto = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      blogId: { default: null, parseHTML: (el) => el.getAttribute("data-blog-id"), renderHTML: (attrs) => (attrs.blogId ? { "data-blog-id": attrs.blogId } : {}) },
    };
  },
}).configure({ inline: false, allowBase64: false, HTMLAttributes: { class: "blog-photo" } });

/** Only what posts support: headings, paragraphs, bold, links, lists and photos (no italics, quotes, code, tables). */
const EXTENSIONS = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    blockquote: false, code: false, codeBlock: false, horizontalRule: false, italic: false, strike: false, underline: false,
    link: { openOnClick: false, autolink: true, linkOnPaste: true, defaultProtocol: "https", isAllowedUri: (url) => safeBlogHref(url) !== null },
  }),
  BlogPhoto,
];

/**
 * What you see is what visitors get: the post text edited as it will look. Saved in the small text format of
 * @kadao/core (blog-doc.ts), so nothing else changes. Photos are uploaded here and placed where the cursor is.
 */
export function BlogRichEditor({ body, onChange, savedImages }: { body: string; onChange: (body: string) => void; savedImages: BlogImage[] }) {
  const upload = useConvexAction(api.media.upload);
  const picker = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  // Until the writer clicks into the text, new photos go at the end (not before the first word).
  const touched = useRef(false);
  const editor = useEditor({
    extensions: EXTENSIONS,
    content: bodyToDoc(body, savedImages),
    immediatelyRender: false,
    editorProps: { attributes: { "aria-label": "Text", "aria-multiline": "true", role: "textbox", class: BODY_STYLE } },
    onUpdate: ({ editor: e }) => onChange(docToBody(e.getJSON())),
    onFocus: () => { touched.current = true; },
  });
  const photoCount = blogImageIds(body).length;

  async function addPhotos(files: FileList | null) {
    if (!files?.length || !editor) return;
    setProblem(null);
    const room = BLOG_LIMITS.images - photoCount;
    const chosen = [...files].slice(0, room);
    if (files.length > room) setProblem(`A post can have up to ${BLOG_LIMITS.images} photos in its text.`);
    setUploading((n) => n + chosen.length);
    for (const file of chosen) {
      try {
        const id = await upload({ purpose: "blog_image", ...await preparePhoto(file) });
        editor.chain().focus(touched.current ? undefined : "end").insertContent({ type: "image", attrs: { src: URL.createObjectURL(file), alt: "", blogId: id } }).run();
      } catch (error) {
        setProblem(`${file.name}: ${errorText(error)}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
      <span className="text-sm font-semibold text-ink">Text</span>
      <div className="overflow-hidden rounded-input border border-line bg-white focus-within:border-primary">
        {editor ? <Toolbar editor={editor} onPhoto={() => picker.current?.click()} uploading={uploading} photosFull={photoCount >= BLOG_LIMITS.images} /> : null}
        {editor ? <PhotoCaption editor={editor} /> : null}
        <EditorContent editor={editor} />
        {editor ? null : <p className="min-h-80 p-4 text-sm text-muted">Loading the editor…</p>}
      </div>
      <input ref={picker} type="file" accept={PHOTO_TYPES} multiple hidden aria-label="Photos for the text" onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
      {problem ? <Alert>{problem}</Alert> : null}
      <p className="text-xs text-muted">
        {body.length.toLocaleString()} / {BLOG_LIMITS.body.toLocaleString()} characters · {photoCount} / {BLOG_LIMITS.images} photos.
        {" "}Photos: JPG, PNG or WebP up to 15 MB, your own or ones you may use. Click a photo to write its caption.
      </p>
    </div>
  );
}

/** Mirrors the public post (BlogBody) so the editor looks like the page. */
const BODY_STYLE = [
  "min-h-80 max-w-none p-4 text-base leading-relaxed text-ink outline-none sm:p-5",
  "[&_p]:my-3 [&_h2]:mt-6 [&_h2]:mb-2 [&_h2]:text-2xl [&_h2]:font-extrabold [&_h3]:mt-4 [&_h3]:mb-2 [&_h3]:text-xl [&_h3]:font-bold",
  "[&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1 [&_li_p]:my-0",
  "[&_a]:font-semibold [&_a]:text-primary [&_a]:underline [&_strong]:font-bold",
  "[&_img]:my-4 [&_img]:max-h-[60vh] [&_img]:w-full [&_img]:rounded-2xl [&_img]:bg-cream [&_img]:object-contain",
  "[&_img.ProseMirror-selectednode]:ring-4 [&_img.ProseMirror-selectednode]:ring-primary/40",
].join(" ");

function Toolbar({ editor, onPhoto, uploading, photosFull }: { editor: Editor; onPhoto: () => void; uploading: number; photosFull: boolean }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h2: e.isActive("heading", { level: 2 }), h3: e.isActive("heading", { level: 3 }), bold: e.isActive("bold"), link: e.isActive("link"),
      bullet: e.isActive("bulletList"), ordered: e.isActive("orderedList"), undo: e.can().undo(), redo: e.can().redo(),
    }),
  });
  const [linking, setLinking] = useState<string | null>(null);
  const linkOk = linking !== null && safeBlogHref(linking) !== null;

  return (
    <div className="border-b border-line bg-cream/60 p-1.5">
      <div className="flex flex-wrap items-center gap-1">
        <Tool label="Heading" active={state.h2} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 size={18} aria-hidden /></Tool>
        <Tool label="Small heading" active={state.h3} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}><Heading3 size={18} aria-hidden /></Tool>
        <Tool label="Bold" active={state.bold} onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={18} aria-hidden /></Tool>
        <Tool label="Bulleted list" active={state.bullet} onClick={() => editor.chain().focus().toggleBulletList().run()}><List size={18} aria-hidden /></Tool>
        <Tool label="Numbered list" active={state.ordered} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered size={18} aria-hidden /></Tool>
        <Tool label="Link" active={state.link} onClick={() => setLinking(linking === null ? ((editor.getAttributes("link").href as string | undefined) ?? "") : null)}><Link2 size={18} aria-hidden /></Tool>
        <Button type="button" variant="outline" size="sm" className="h-9" disabled={uploading > 0 || photosFull} onClick={onPhoto}>
          <ImagePlus size={16} aria-hidden /> {uploading ? `Uploading ${uploading}…` : "Add photo"}
        </Button>
        <span className="ml-auto flex gap-1">
          <Tool label="Undo" disabled={!state.undo} onClick={() => editor.chain().focus().undo().run()}><Undo2 size={18} aria-hidden /></Tool>
          <Tool label="Redo" disabled={!state.redo} onClick={() => editor.chain().focus().redo().run()}><Redo2 size={18} aria-hidden /></Tool>
        </span>
      </div>
      {linking !== null ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <Input aria-label="Link address" value={linking} onChange={(e) => setLinking(e.target.value)} placeholder="/resorts or https://…" className="h-9 min-w-0 flex-1 basis-48" autoFocus />
          <Button type="button" size="sm" disabled={!linkOk} onClick={() => {
            editor.chain().focus().extendMarkRange("link").setLink({ href: safeBlogHref(linking!)! }).run();
            setLinking(null);
          }}>Apply</Button>
          {state.link ? <Button type="button" variant="outline" size="sm" onClick={() => { editor.chain().focus().extendMarkRange("link").unsetLink().run(); setLinking(null); }}>Remove link</Button> : null}
          <span className="basis-full text-xs text-muted">Select words first. A Kadao page (/resorts, /blog/…) or an https address.</span>
        </div>
      ) : null}
    </div>
  );
}

/** When a photo is selected: its caption (shown under it, and read by screen readers). */
function PhotoCaption({ editor }: { editor: Editor }) {
  const photo = useEditorState({ editor, selector: ({ editor: e }) => (e.isActive("image") ? { alt: (e.getAttributes("image").alt as string | null) ?? "" } : null) });
  if (!photo) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-white p-2">
      <label className="flex min-w-0 flex-1 basis-60 items-center gap-2 text-sm font-semibold text-ink">
        Caption
        <Input value={photo.alt} maxLength={160} placeholder="What the photo shows" className="h-9 min-w-0 flex-1 font-normal"
          onChange={(e) => editor.chain().updateAttributes("image", { alt: e.target.value }).run()} />
      </label>
      <Button type="button" variant="outline" size="sm" onClick={() => editor.chain().focus().deleteSelection().run()}>Remove photo</Button>
    </div>
  );
}

function Tool({ label, active = false, disabled = false, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Button type="button" variant={active ? "default" : "ghost"} size="sm" aria-label={label} aria-pressed={active} title={label} disabled={disabled}
      onMouseDown={(e) => e.preventDefault()} onClick={onClick} className="size-9 p-0">
      {children}
    </Button>
  );
}
