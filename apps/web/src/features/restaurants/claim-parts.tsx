"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { MAX_CLAIM_PHOTOS } from "@kadao/core";
import { useAction as useConvexAction } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { ImagePlus, X } from "lucide-react";
import { useState } from "react";

import { UserFacingError } from "@/lib/errors";

/** Claim statuses as both sides read them (P2-14). */
export const CLAIM_STATUS: Record<string, { label: string; tone: "warning" | "success" | "neutral" | "primary" | "danger" }> = {
  open: { label: "Waiting for the restaurant", tone: "warning" },
  in_person: { label: "Refunded in person? Waiting for the customer", tone: "primary" },
  declined: { label: "Declined by the restaurant", tone: "neutral" },
  escalated: { label: "Kadao is deciding", tone: "warning" },
  refunded: { label: "Refunded", tone: "success" },
  closed: { label: "Closed", tone: "neutral" },
};

/** Upload chosen images to storage (private: a claim photo is seen by the customer, the restaurant and Kadao; a bug screenshot by Kadao). */
export function usePhotoUpload(purpose: FunctionArgs<typeof api.media.upload>["purpose"] = "restaurant_claim") {
  const uploadMedia = useConvexAction(api.media.upload);
  return async (file: File): Promise<Id<"_storage">> => {
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) throw new UserFacingError("Choose a photo (JPG or PNG) under 5 MB.");
    return await uploadMedia({ purpose, bytes: await file.arrayBuffer(), mime: file.type });
  };
}

/** Pick up to `max` photos; they upload when the form is sent. */
export function PhotoPicker({ files, onChange, id, max = MAX_CLAIM_PHOTOS }: { files: File[]; onChange: (files: File[]) => void; id: string; max?: number }) {
  const [previews] = useState(() => new Map<File, string>());
  const url = (f: File) => {
    if (!previews.has(f)) previews.set(f, URL.createObjectURL(f));
    return previews.get(f)!;
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {files.map((f, i) => (
        <span key={`${f.name}-${i}`} className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img loading="lazy" decoding="async" src={url(f)} alt={`Photo ${i + 1}`} className="size-20 rounded-xl object-cover" />
          <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => onChange(files.filter((_, j) => j !== i))} className="absolute -right-2 -top-2 flex size-7 items-center justify-center rounded-full bg-ink text-white">
            <X size={14} aria-hidden />
          </button>
        </span>
      ))}
      {files.length < max ? (
        <label htmlFor={id} className="flex size-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line text-xs font-semibold text-muted hover:border-primary hover:text-primary">
          <ImagePlus size={20} aria-hidden /> Add photo
          <input id={id} type="file" accept="image/*" multiple className="sr-only" onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            onChange([...files, ...picked].slice(0, max));
            e.target.value = "";
          }} />
        </label>
      ) : null}
    </div>
  );
}

/** Photos attached to a claim or an answer. */
export function PhotoStrip({ urls, label }: { urls: string[]; label: string }) {
  if (urls.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2" aria-label={label}>
      {urls.map((u, i) => (
        <a key={u} href={u} target="_blank" rel="noreferrer" className="block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img loading="lazy" decoding="async" src={u} alt={`${label} ${i + 1}`} className="size-20 rounded-xl object-cover" />
        </a>
      ))}
    </div>
  );
}
