"use client";

import { api } from "@kadao/backend/api";
import { SHARE_APP_LABEL, shareApps, shareAppUrl, shareLink, type ShareMedium } from "@kadao/core";
import { useConvexAuth, useMutation } from "convex/react";
import { Check, Link2, Share2 } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useShareVisit } from "@/lib/lead-tracking";

import { ShareIcon, shareTarget, usePhoneShare } from "./share-apps";

type Kind = "resort" | "restaurant" | "guide";
const PATH: Record<Kind, string> = { resort: "/resorts", restaurant: "/restaurants", guide: "/guides" };
const item = "min-h-11 cursor-pointer gap-3 rounded-lg px-3 font-semibold text-ink";

/**
 * Share a listing (G-01, decided 2026-12-14). Phones open the share sheet; computers, and phone browsers without one,
 * open a menu of apps and "Copy link". The link is tagged as a customer share, with the signed-in customer's code, so
 * Kadao can count the visits it brings. Also counts the visit when this page was opened from a shared link.
 */
export function ShareButton({ kind, listingId, name, className = "" }: { kind: Kind; listingId: string; name: string; className?: string }) {
  useShareVisit(kind, listingId);
  const { isAuthenticated } = useConvexAuth();
  const myCode = useMutation(api.shares.myCode);
  const { phone, sheet } = usePhoneShare();
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Fetched before the tap: Safari only opens the share sheet or copies when nothing is awaited first.
  useEffect(() => {
    if (isAuthenticated && !code) void myCode({}).then(setCode, () => undefined);
  }, [isAuthenticated, myCode, code]);

  const title = `${name} on Kadao`;
  const link = (medium: ShareMedium) => shareLink(window.location.origin, `${PATH[kind]}/${listingId}`, medium, isAuthenticated ? code : null);

  async function copy() {
    const url = link("copy_link");
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("Copy this link", url);
    }
  }

  const face = <>{copied ? <Check size={16} aria-hidden /> : <Share2 size={16} aria-hidden />}{copied ? "Link copied" : "Share"}</>;
  if (sheet) {
    return (
      // Closing the share sheet rejects: nothing to do then.
      <Button type="button" variant="outline" size="sm" className={className} onClick={() => void navigator.share({ title, url: link("share_sheet") }).catch(() => undefined)}>{face}</Button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" className={className} aria-live="polite">{face}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="grid w-72 grid-cols-2 rounded-2xl p-2">
        <ShareAppItems phone={phone} title={title} link={link} />
        <DropdownMenuItem className={item} onSelect={() => void copy()}><Link2 size={20} aria-hidden />Copy link</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Its own component, so it runs only while the menu is open: the server also draws this page, and has no page address. */
function ShareAppItems({ phone, title, link }: { phone: boolean; title: string; link: (medium: ShareMedium) => string }) {
  return shareApps({ phone, image: false }).map((app) => {
    const href = shareAppUrl(app, { url: link(app), title });
    return (
      <DropdownMenuItem key={app} asChild className={item}>
        <a href={href} {...shareTarget(href)}><ShareIcon app={app} />{SHARE_APP_LABEL[app]}</a>
      </DropdownMenuItem>
    );
  });
}
