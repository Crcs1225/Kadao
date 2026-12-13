"use client";

import { api } from "@kadao/backend/api";
import { shareLink, type ShareMedium } from "@kadao/core";
import { useConvexAuth, useMutation } from "convex/react";
import { Check, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useShareVisit } from "@/lib/lead-tracking";

type Kind = "resort" | "restaurant" | "guide";
const PATH: Record<Kind, string> = { resort: "/resorts", restaurant: "/restaurants", guide: "/guides" };

/**
 * Share a listing (G-01, decided 2026-12-14). Phones open the share sheet; computers copy the link. The link is tagged
 * as a customer share, with the signed-in customer's code, so Kadao can count the visits it brings. Also counts the
 * visit when this page was opened from a shared link.
 */
export function ShareButton({ kind, listingId, name, className = "" }: { kind: Kind; listingId: string; name: string; className?: string }) {
  useShareVisit(kind, listingId);
  const { isAuthenticated } = useConvexAuth();
  const myCode = useMutation(api.shares.myCode);
  const code = useRef<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Fetched before the tap: Safari only opens the share sheet or copies when nothing is awaited first.
  useEffect(() => {
    if (isAuthenticated && !code.current) void myCode({}).then((c) => { code.current = c; }, () => undefined);
  }, [isAuthenticated, myCode]);

  async function share() {
    const sheet = typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;
    const link = (medium: ShareMedium) => shareLink(window.location.origin, `${PATH[kind]}/${listingId}`, medium, code.current);
    if (sheet) {
      try {
        await navigator.share({ title: `${name} on Kadao`, url: link("share_sheet") });
      } catch {
        // Closed the share sheet: nothing to do.
      }
      return;
    }
    const url = link("copy_link");
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("Copy this link", url);
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" className={className} onClick={() => void share()} aria-live="polite">
      {copied ? <Check size={16} aria-hidden /> : <Share2 size={16} aria-hidden />}{copied ? "Link copied" : "Share"}
    </Button>
  );
}
