"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { ImagePlus } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";

import { useAction } from "./use-action";

/** Photos chosen in the form, uploaded when it is saved. `url` is the local preview. */
export type NewPhoto = { file: File; url: string };

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIDE = 1920;
const MAX_STAY_PHOTOS = 20;
/** The server takes 12 uploads a minute from one person. */
const MAX_AT_ONCE = 10;

/** A phone photo is often over the 5 MB limit: send a JPEG of at most 1920 px, which also leaves out the photo's location. */
export async function shrinkPhoto(file: File): Promise<{ mime: string; bytes: ArrayBuffer }> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
  if (!blob) throw new Error("The photo could not be read.");
  return { mime: "image/jpeg", bytes: await blob.arrayBuffer() };
}

/** Photos of a listing in the super admin's form: the saved ones (changed at once) and new ones (sent on save). */
export function ListingPhotos({ kind, id, photos, onChange, disabled }: {
  kind: "resort" | "restaurant"; id: string | undefined; photos: NewPhoto[]; onChange: (next: NewPhoto[]) => void; disabled: boolean;
}) {
  const saved = useQuery(api.listingAdmin.photos, id ? { kind, id } : "skip") ?? [];
  const change = useMutation(api.listingAdmin.changePhoto);
  const confirm = useConfirm();
  const { error, pending, run } = useAction();
  const picker = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<string | null>(null);
  const one = kind === "restaurant";
  const room = one ? 1 : Math.min(MAX_AT_ONCE, MAX_STAY_PHOTOS - saved.length) - photos.length;

  async function choose(list: FileList | null) {
    const files = [...(list ?? [])];
    if (!files.length) return;
    const good: NewPhoto[] = [];
    for (const file of files) {
      const readable = TYPES.includes(file.type) && await createImageBitmap(file).then((b) => { b.close(); return true; }, () => false);
      if (readable && good.length < room) good.push({ file, url: URL.createObjectURL(file) });
    }
    setNote(good.length === files.length ? null : `${files.length - good.length} not added. Use JPG, PNG or WebP, ${one ? "one photo" : `up to ${MAX_AT_ONCE} at a time and ${MAX_STAY_PHOTOS} in all`}.`);
    if (!good.length) return;
    if (one) for (const p of photos) URL.revokeObjectURL(p.url);
    onChange(one ? good : [...photos, ...good]);
  }

  async function remove(photoId: (typeof saved)[number]["id"]) {
    if (await confirm({ title: "Remove this photo?", body: "It is deleted from the listing right away.", confirmLabel: "Remove", danger: true })) {
      await run(() => change({ kind, id: id!, photoId, change: "remove" }));
    }
  }

  const small = "min-h-9 px-2 text-xs";
  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="text-sm font-semibold">{one ? "Photo" : "Photos"} <span className="font-normal text-muted">(optional; use your own or ones you may use)</span></legend>
      {saved.length + photos.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {saved.map((p, i) => (
            <li key={p.id} className="min-w-0">
              {/* Signed Convex storage URL, so a plain <img>. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`Photo ${i + 1}`} className="aspect-video w-full rounded-xl bg-cream object-cover" />
              <div className="flex flex-wrap items-center gap-1">
                {one ? null : i === 0 ? <span className="px-2 text-xs font-semibold text-primary">Cover</span>
                  : <Button type="button" variant="link" className={small} disabled={disabled || pending} onClick={() => void run(() => change({ kind, id: id!, photoId: p.id, change: "cover" }))}>Make cover</Button>}
                <Button type="button" variant="link" className={`${small} text-danger`} disabled={disabled || pending} onClick={() => void remove(p.id)}>Remove</Button>
              </div>
            </li>
          ))}
          {photos.map((p) => (
            <li key={p.url} className="min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={p.file.name} className="aspect-video w-full rounded-xl bg-cream object-cover" />
              <div className="flex flex-wrap items-center gap-1">
                <span className="px-2 text-xs text-muted">{one && saved.length ? "Replaces it on save" : "Added on save"}</span>
                <Button type="button" variant="link" className={`${small} text-danger`} disabled={disabled} onClick={() => { URL.revokeObjectURL(p.url); onChange(photos.filter((x) => x !== p)); }}>Remove</Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <input ref={picker} type="file" accept={TYPES.join(",")} multiple={!one} hidden aria-label={one ? "Photo" : "Photos"}
        onChange={(e) => { void choose(e.target.files).finally(() => { if (picker.current) picker.current.value = ""; }); }} />
      <div><Button type="button" variant="outline" disabled={disabled || room < 1} onClick={() => picker.current?.click()}><ImagePlus size={16} aria-hidden /> {one ? (saved.length || photos.length ? "Change photo" : "Add photo") : "Add photos"}</Button></div>
      {note ? <p role="status" className="text-xs text-danger">{note}</p> : null}
      {error ? <p role="alert" className="text-xs text-danger">{error}</p> : null}
    </fieldset>
  );
}
