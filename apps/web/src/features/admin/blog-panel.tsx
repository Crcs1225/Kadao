"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { BLOG_LIMITS, BLOG_TAGS, blogSlug } from "@kadao/core";
import { useAction as useConvexAction, useMutation, useQuery } from "convex/react";
import { ExternalLink, Plus, Star, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Alert, Pill } from "@/components/ui/console-ui";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { Textarea } from "@/components/ui/textarea";
import { manilaDateTime } from "@/lib/format";
import { preparePhoto } from "@/lib/photo";

import { BlogRichEditor } from "./blog-rich-editor";
import { useAction } from "./use-action";

const label = "grid gap-1 text-sm font-semibold text-ink";

/**
 * Blog (decided 2026-12-14): admins write posts about Bolinao. A post is a draft until published; featured posts
 * show first on /blog. Text uses a small format: "## Heading", "- list", **bold**, [link](/resorts).
 */
export function BlogPanel() {
  const posts = useQuery(api.blog.adminList, {});
  const [editing, setEditing] = useState<Id<"blogPosts"> | "new" | null>(null);
  // Tags admins added before are offered again, so one tag is not spelled two ways.
  const knownTags = [...new Set((posts ?? []).flatMap((p) => p.tags))];
  if (editing) return <BlogEditor postId={editing === "new" ? null : editing} knownTags={knownTags} onDone={() => setEditing(null)} />;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted">Stories on the public <a href="/blog" target="_blank" className="font-semibold text-primary underline">blog</a> bring visitors to Kadao. Drafts are only seen here. Check every fact, and list your sources. Changes show on the public blog within about 5 minutes.</p>
        <Button type="button" onClick={() => setEditing("new")}><Plus size={16} aria-hidden /> New post</Button>
      </div>
      {posts === undefined ? <Loading label="Loading posts…" className="rounded-[2rem] bg-white p-8" />
        : !posts.length ? <p className="rounded-[2rem] bg-white p-8 text-sm text-muted">No posts yet. Write the first one.</p> : (
          <ul className="space-y-3">
            {posts.map((p) => (
              <li key={p._id} className="flex flex-wrap items-center gap-3 rounded-[2rem] border border-line bg-white p-4 shadow-soft">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="font-bold text-ink">{p.title} {p.featured ? <Star size={14} className="inline text-warning" aria-label="Featured" /> : null}</p>
                  <p className="text-xs text-muted">/blog/{p.slug} · {p.tags.join(", ") || "no tags"} · edited {manilaDateTime(p.updatedAt)}</p>
                </div>
                <Pill tone={p.status === "published" ? "success" : "neutral"}>{p.status === "published" ? "Published" : "Draft"}</Pill>
                <Button type="button" variant="outline" size="sm" onClick={() => setEditing(p._id)}>Edit</Button>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

type Source = { label: string; url: string };

function BlogEditor({ postId, knownTags, onDone }: { postId: Id<"blogPosts"> | null; knownTags: string[]; onDone: () => void }) {
  const post = useQuery(api.blog.adminGet, postId ? { postId } : "skip");
  if (postId && post === undefined) return <Loading label="Loading the post…" className="rounded-[2rem] bg-white p-8" />;
  if (postId && post === null) {
    return (
      <div className="grid justify-items-start gap-3">
        <Alert>This post was deleted.</Alert>
        <Button type="button" variant="outline" onClick={onDone}>Back to posts</Button>
      </div>
    );
  }
  return <EditorForm key={postId ?? "new"} post={post ?? null} knownTags={knownTags} onDone={onDone} />;
}

function EditorForm({ post, knownTags, onDone }: { post: NonNullable<ReturnType<typeof useQuery<typeof api.blog.adminGet>>> | null; knownTags: string[]; onDone: () => void }) {
  const save = useMutation(api.blog.save);
  const setStatus = useMutation(api.blog.setStatus);
  const remove = useMutation(api.blog.remove);
  const upload = useConvexAction(api.media.upload);
  const confirm = useConfirm();
  const { error, pending, run } = useAction();
  const [title, setTitle] = useState(post?.title ?? "");
  const [slug, setSlug] = useState(post?.slug ?? "");
  const [excerpt, setExcerpt] = useState(post?.excerpt ?? "");
  const [body, setBody] = useState(post?.body ?? "");
  const [tags, setTags] = useState<string[]>(post?.tags ?? []);
  const [newTag, setNewTag] = useState("");
  const [featured, setFeatured] = useState(post?.featured ?? false);
  const [coverAlt, setCoverAlt] = useState(post?.coverAlt ?? "");
  const [cover, setCover] = useState<File | null>(null);
  // The uploaded cover, kept so a retry after a refused save does not upload the same photo again.
  const uploaded = useRef<{ file: File; id: Id<"_storage"> } | null>(null);
  const [removeCover, setRemoveCover] = useState(false);
  const [sources, setSources] = useState<Source[]>(post?.sources ?? []);
  const coverPreview = useObjectUrl(cover);
  const published = post?.status === "published";
  const changed = title !== (post?.title ?? "") || slug !== (post?.slug ?? "") || excerpt !== (post?.excerpt ?? "") || body !== (post?.body ?? "")
    || cover !== null || removeCover || featured !== (post?.featured ?? false) || coverAlt !== (post?.coverAlt ?? "")
    || JSON.stringify(tags) !== JSON.stringify(post?.tags ?? []) || JSON.stringify(sources) !== JSON.stringify(post?.sources ?? []);
  const tagChoices = [...new Set([...BLOG_TAGS, ...knownTags, ...tags])];

  const toggleTag = (t: string) => setTags((now) => (now.includes(t) ? now.filter((x) => x !== t) : now.length >= BLOG_LIMITS.tags ? now : [...now, t]));

  async function persist() {
    let coverId: Id<"_storage"> | undefined;
    if (cover) {
      if (uploaded.current?.file !== cover) {
        uploaded.current = { file: cover, id: await upload({ purpose: "blog_cover", ...await preparePhoto(cover) }) };
      }
      coverId = uploaded.current.id;
    }
    const id = await save({
      ...(post ? { postId: post._id } : {}), title, slug: slug || blogSlug(title), excerpt, body, tags, featured,
      coverAlt, sources: sources.filter((s) => s.label.trim() || s.url.trim()),
      ...(coverId ? { coverId } : {}), ...(removeCover ? { removeCover: true } : {}),
    });
    return id;
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void run(async () => { await persist(); onDone(); });
  }

  return (
    <form onSubmit={onSubmit} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5 rounded-[2rem] bg-white p-5 shadow-soft sm:p-8">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-xl font-extrabold text-ink">{post ? "Edit post" : "New post"}</h2>
        {post ? <Pill tone={published ? "success" : "neutral"}>{published ? "Published" : "Draft"}</Pill> : null}
        {published ? <a href={`/blog/${post!.slug}`} target="_blank" className="inline-flex items-center gap-1 text-sm font-semibold text-primary underline">View <ExternalLink size={14} aria-hidden /></a> : null}
      </div>
      <label className={label}>Title<Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={BLOG_LIMITS.title} required /></label>
      <label className={label}>
        Web address <span className="font-normal text-muted">(kadao.app/blog/…; blank = from the title{published ? ". Changing it breaks links people shared" : ""})</span>
        <Input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} placeholder={blogSlug(title) || "cape-bolinao-lighthouse"} maxLength={80} />
      </label>
      <label className={label}>
        Short summary <span className="font-normal text-muted">(shown in lists and search results; blank = the first paragraph)</span>
        <Textarea value={excerpt} onChange={(e) => setExcerpt(e.target.value)} maxLength={BLOG_LIMITS.excerpt} className="h-20 py-2" />
      </label>
      <BlogRichEditor body={body} onChange={setBody} savedImages={post?.images ?? []} />
      <fieldset className="grid min-w-0 gap-2">
        <legend className="text-sm font-semibold text-ink">Tags <span className="font-normal text-muted">(up to {BLOG_LIMITS.tags})</span></legend>
        <div className="flex flex-wrap gap-2">
          {tagChoices.map((t) => (
            <button key={t} type="button" aria-pressed={tags.includes(t)} onClick={() => toggleTag(t)}
              className={`min-h-9 rounded-full border px-3 text-sm font-bold ${tags.includes(t) ? "border-primary bg-primary text-white" : "border-line bg-white text-ink"}`}>{t}</button>
          ))}
        </div>
        <div className="flex w-full max-w-sm gap-2">
          <Input aria-label="New tag" className="min-w-0 flex-1" value={newTag} onChange={(e) => setNewTag(e.target.value)} placeholder="Add a tag" maxLength={BLOG_LIMITS.tag} />
          <Button type="button" variant="outline" onClick={() => {
            const typed = newTag.trim().replace(/\s+/g, " ");
            const t = typed && (tagChoices.find((c) => c.toLowerCase() === typed.toLowerCase()) ?? typed.charAt(0).toUpperCase() + typed.slice(1));
            if (t && !tags.includes(t)) toggleTag(t);
            setNewTag("");
          }}>Add</Button>
        </div>
      </fieldset>
      <label className="flex items-center gap-3 text-sm font-semibold text-ink">
        <Checkbox checked={featured} onCheckedChange={(v) => setFeatured(v === true)} /> Featured (shown first on the blog; the newest 3 featured posts appear)
      </label>
      <div className="grid min-w-0 gap-2">
        <span className="text-sm font-semibold text-ink">Cover photo <span className="font-normal text-muted">(JPG, PNG or WebP, up to 15 MB; use your own photo or one you may use)</span></span>
        {coverPreview || (post?.coverUrl && !removeCover)
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={coverPreview ?? post!.coverUrl!} alt={coverAlt} className="aspect-[16/9] w-full max-w-md rounded-2xl object-cover" /> : null}
        <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Cover photo" className="w-full min-w-0 max-w-full text-sm" onChange={(e) => { setCover(e.target.files?.[0] ?? null); setRemoveCover(false); }}/>
        {post?.coverUrl && !cover ? <label className="flex items-center gap-2 text-sm"><Checkbox checked={removeCover} onCheckedChange={(v) => setRemoveCover(v === true)} /> Remove the cover photo</label> : null}
        <label className={label}>Describe the photo <span className="font-normal text-muted">(for screen readers)</span><Input value={coverAlt} onChange={(e) => setCoverAlt(e.target.value)} maxLength={BLOG_LIMITS.coverAlt} /></label>
      </div>
      <fieldset className="grid min-w-0 gap-2">
        <legend className="text-sm font-semibold text-ink">Sources <span className="font-normal text-muted">(where the facts come from; https links)</span></legend>
        {sources.map((s, i) => (
          <div key={i} className="flex flex-wrap gap-2">
            <Input aria-label={`Source ${i + 1} name`} value={s.label} placeholder="Wikipedia: Cape Bolinao Lighthouse" className="min-w-0 flex-1 basis-48"
              onChange={(e) => setSources((all) => all.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <Input aria-label={`Source ${i + 1} link`} value={s.url} placeholder="https://…" className="min-w-0 flex-1 basis-48"
              onChange={(e) => setSources((all) => all.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
            <Button type="button" variant="outline" aria-label={`Remove source ${i + 1}`} onClick={() => setSources((all) => all.filter((_, j) => j !== i))}><Trash2 size={16} aria-hidden /></Button>
          </div>
        ))}
        {sources.length < BLOG_LIMITS.sources ? <Button type="button" variant="outline" className="justify-self-start" onClick={() => setSources((all) => [...all, { label: "", url: "" }])}><Plus size={16} aria-hidden /> Add a source</Button> : null}
      </fieldset>
      {error ? <Alert>{error}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => void run(async () => {
          const id = await persist();
          await setStatus({ postId: id, status: published ? "draft" : "published" });
          onDone();
        })}>{published ? "Save and unpublish" : "Save and publish"}</Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={() => void (async () => {
          if (changed && !(await confirm({ title: "Leave without saving?", body: "Your changes to this post are not saved.", confirmLabel: "Leave", danger: true }))) return;
          onDone();
        })()}>Cancel</Button>
        {post ? (
          <Button type="button" variant="ghost" className="ml-auto text-danger" disabled={pending} onClick={() => void run(async () => {
            if (!(await confirm({ title: "Delete this post?", body: "The post, its text and its cover photo are deleted for good.", confirmLabel: "Delete", danger: true }))) return;
            await remove({ postId: post._id });
            onDone();
          })}><Trash2 size={16} aria-hidden /> Delete</Button>
        ) : null}
      </div>
    </form>
  );
}

/** A link to show a chosen file before it is uploaded; freed when the file changes. */
function useObjectUrl(file: File | null) {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return url;
}
