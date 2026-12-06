"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { Heart } from "lucide-react";
import { useState } from "react";

import { errorText } from "@/lib/errors";
import { useConfirm } from "@/components/ui/confirm-dialog";

export type FavoriteKind = "stay" | "restaurant" | "dish" | "tour" | "guide";

/**
 * Save or unsave something as a favorite. Shown only to signed-in tourists. Place it outside any
 * link (a button inside a link is invalid): for cards, position it over the card's corner.
 */
export function HeartButton({ kind, targetId, name, className = "" }: { kind: FavoriteKind; targetId: string; name: string; className?: string }) {
  const profile = useQuery(api.me.profile, {});
  const saved = useQuery(api.favorites.ids, profile?.activeRole === "tourist" ? { kind } : "skip");
  const toggle = useMutation(api.favorites.toggle);
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  if (profile?.activeRole !== "tourist" || saved === undefined) return null;
  const on = saved.includes(targetId);
  return (
    <button type="button" aria-pressed={on} aria-label={on ? `Remove ${name} from favorites` : `Save ${name} to favorites`} disabled={busy}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setBusy(true);
        toggle({ kind, targetId, favorite: !on })
          .catch((err: unknown) => confirm({ title: "Could not save this favorite", body: errorText(err), confirmLabel: "OK", cancelLabel: null }))
          .finally(() => setBusy(false));
      }}
      className={`grid size-10 shrink-0 place-items-center rounded-full border border-line bg-white/95 shadow-soft transition hover:scale-105 ${on ? "text-danger" : "text-muted hover:text-danger"} ${className}`}>
      <Heart size={18} fill={on ? "currentColor" : "none"} aria-hidden />
    </button>
  );
}
