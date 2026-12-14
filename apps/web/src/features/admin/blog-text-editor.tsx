"use client";

import { api } from "@kadao/backend/api";
import { BLOG_LIMITS, blogImageIds, blogImageLine } from "@kadao/core";
import { useAction as useConvexAction } from "convex/react";
import { Bold, Heading2, ImagePlus, Link2, List, ListOrdered } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/console-ui";
import { Textarea } from "@/components/ui/textarea";
import { BlogBody, type BlogImage } from "@/features/blog/blog-body";
import { errorText } from "@/lib/errors";

const PHOTO_TYPES = "image/jpeg,image/png,image/webp";
const CAPTION = "Describe the photo";

/**
 * The post text with a small toolbar, so writers do not need to know the format: headings, bold, lists, links and
 * photos (uploaded here and placed where the cursor is, as their own line with a caption). Preview shows the post
 * as visitors will see it.
 */
export function BlogTextEditor({ body, onChange, savedImages }: { body: string; onChange: (body: string) => void; savedImages: BlogImage[] }) {
  const upload = useConvexAction(api.media.upload);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  // Where the writer last put the cursor; until they do, new things go at the end of the text.
  const cursor = useRef<{ start: number; end: number } | null>(null);
  const [preview, setPreview] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  // Photos uploaded in this session, shown from the device until the post is saved.
  const [local, setLocal] = useState<BlogImage[]>([]);
  const images = [...savedImages, ...local];
  const photoCount = blogImageIds(body).length;

  /** Replace the selection (or insert at the cursor), then select `select` inside what was inserted. */
  function replaceSelection(make: (selected: string) => { text: string; select?: [number, number] }) {
    const el = area.current;
    const start = Math.min(cursor.current?.start ?? body.length, body.length);
    const end = Math.min(cursor.current?.end ?? body.length, body.length);
    const { text, select } = make(body.slice(start, end));
    onChange(body.slice(0, start) + text + body.slice(end));
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const [from, to] = select ?? [text.length, text.length];
      el.setSelectionRange(start + from, start + to);
      cursor.current = { start: start + from, end: start + to };
    });
  }

  const wrap = (mark: string, placeholder: string) => replaceSelection((s) => {
    const inner = s || placeholder;
    return { text: `${mark}${inner}${mark}`, select: [mark.length, mark.length + inner.length] };
  });

  /** Start each selected line (or a new line) with `prefix`, on its own block. */
  const prefixLines = (prefix: (index: number) => string, placeholder: string) => replaceSelection((s) => {
    const lines = (s || placeholder).split("\n");
    const text = lines.map((line, i) => `${prefix(i)}${line.replace(/^(#{2,3}|[-*]|\d+[.)])\s+/, "")}`).join("\n");
    const lead = blockStart() ? "" : "\n\n";
    return { text: `${lead}${text}\n\n`, select: s ? undefined : [lead.length + prefix(0).length, lead.length + text.length] };
  });

  /** Whether the cursor is at the start of a block (start of text, or after a blank line). */
  function blockStart() {
    const at = Math.min(cursor.current?.start ?? body.length, body.length);
    const before = body.slice(0, at);
    return before.trim() === "" || /\n\s*\n\s*$/.test(before);
  }

  const link = () => replaceSelection((s) => {
    const label = s || "link text";
    return { text: `[${label}](/resorts)`, select: [label.length + 3, label.length + 11] };
  });

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setProblem(null);
    const room = BLOG_LIMITS.images - photoCount;
    const chosen = [...files].slice(0, room);
    if (files.length > room) setProblem(`A post can have up to ${BLOG_LIMITS.images} photos in its text.`);
    setUploading((n) => n + chosen.length);
    const lines: string[] = [];
    for (const file of chosen) {
      try {
        const id = await upload({ purpose: "blog_image", bytes: await file.arrayBuffer(), mime: file.type });
        setLocal((all) => [...all, { id, url: URL.createObjectURL(file) }]);
        lines.push(blogImageLine(id, CAPTION));
      } catch (error) {
        setProblem(`${file.name}: ${errorText(error)}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (!lines.length) return;
    replaceSelection(() => {
      const lead = blockStart() ? "" : "\n\n";
      const text = `${lead}${lines.join("\n\n")}\n\n`;
      // Select the first caption, so the writer can type over it.
      const from = lead.length + 2;
      return { text, select: [from, from + CAPTION.length] };
    });
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-sm font-semibold text-ink">Text</span>
        {preview ? null : (
          <>
            <Tool label="Heading" onClick={() => prefixLines(() => "## ", "Heading")}><Heading2 size={16} aria-hidden /></Tool>
            <Tool label="Bold" onClick={() => wrap("**", "bold text")}><Bold size={16} aria-hidden /></Tool>
            <Tool label="Bulleted list" onClick={() => prefixLines(() => "- ", "List item")}><List size={16} aria-hidden /></Tool>
            <Tool label="Numbered list" onClick={() => prefixLines((i) => `${i + 1}. `, "List item")}><ListOrdered size={16} aria-hidden /></Tool>
            <Tool label="Link" onClick={link}><Link2 size={16} aria-hidden /></Tool>
            <Button type="button" variant="outline" size="sm" disabled={uploading > 0 || photoCount >= BLOG_LIMITS.images} onClick={() => picker.current?.click()}>
              <ImagePlus size={16} aria-hidden /> {uploading ? `Uploading ${uploading}…` : "Add photo"}
            </Button>
            <input ref={picker} type="file" accept={PHOTO_TYPES} multiple hidden aria-label="Photos for the text" onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
          </>
        )}
        <Button type="button" variant="outline" size="sm" className="ml-auto" onClick={() => setPreview((v) => !v)}>{preview ? "Write" : "Preview"}</Button>
      </div>
      {preview
        ? <div className="min-h-64 overflow-hidden rounded-input border border-line p-4"><BlogBody body={body} images={images} /></div>
        : <Textarea ref={area} aria-label="Text" value={body} onChange={(e) => onChange(e.target.value)}
            onSelect={(e) => { cursor.current = { start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd }; }} maxLength={BLOG_LIMITS.body} required className="min-h-80 py-2 font-mono text-sm leading-relaxed" />}
      {problem ? <Alert>{problem}</Alert> : null}
      <p className="text-xs text-muted">
        {body.length.toLocaleString()} / {BLOG_LIMITS.body.toLocaleString()} characters · {photoCount} / {BLOG_LIMITS.images} photos.
        {" "}Select words and press a button, or type: ## heading, - list, **bold**, [text](/resorts). A blank line starts a new paragraph.
        {" "}Photos: JPG, PNG or WebP up to 5 MB, your own or ones you may use; type a caption over &quot;{CAPTION}&quot;.
      </p>
    </div>
  );
}

function Tool({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Button type="button" variant="outline" size="sm" aria-label={label} title={label} onClick={onClick} className="size-9 p-0">
      {children}
    </Button>
  );
}
