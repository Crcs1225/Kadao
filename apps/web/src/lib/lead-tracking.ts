"use client";

import { api } from "@kadao/backend/api";
import { leadSource, type ContactChannel, type LeadListingKind, type LeadSource } from "@kadao/core";
import { useMutation } from "convex/react";
import { useCallback, useEffect } from "react";

import { manilaToday } from "@/lib/format";
import { TENANT } from "@/lib/tenant";

/**
 * Free-listing leads (decided 2026-12-13): where a visit came from (UTM tags or the referring site),
 * kept for 30 days in this browser with an anonymous random id, and sent with each listing view or
 * contact tap. Nothing personal is stored.
 */

const VISITOR_KEY = "kadao_visitor";
const SOURCE_KEY = "kadao_source";
const SOURCE_DAYS = 30;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function visitorId(): string | null {
  const store = storage();
  if (!store) return null;
  let id = store.getItem(VISITOR_KEY);
  if (!id || !/^[a-z0-9]{16,40}$/.test(id)) {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    id = Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 24);
    store.setItem(VISITOR_KEY, id);
  }
  return id;
}

/** Remember where this visit came from. A tagged or outside link replaces the last one; a plain visit keeps it. */
export function captureSource() {
  const store = storage();
  if (!store) return;
  const params = new URLSearchParams(window.location.search);
  const from = leadSource(
    { source: params.get("utm_source"), medium: params.get("utm_medium"), campaign: params.get("utm_campaign") },
    document.referrer || null, window.location.hostname,
  );
  if (from.source === "direct") return;
  store.setItem(SOURCE_KEY, JSON.stringify({ ...from, at: Date.now() }));
}

function currentSource(): LeadSource | null {
  try {
    const saved = JSON.parse(storage()?.getItem(SOURCE_KEY) ?? "null") as (LeadSource & { at: number }) | null;
    if (!saved || typeof saved.source !== "string" || Date.now() - saved.at > SOURCE_DAYS * 86_400_000) return null;
    return { source: saved.source, medium: saved.medium, campaign: saved.campaign };
  } catch {
    return null;
  }
}

/** Runs once per page load from the root layout. */
export function SourceCapture() {
  useEffect(() => { captureSource(); }, []);
  return null;
}

type Track = { kind: LeadListingKind; listingId: string; event: "view" } | { kind: LeadListingKind; listingId: string; event: "contact"; channel: ContactChannel };

/** Send one lead. Never throws and never waits: counting must not get in the tourist's way. */
export function useTrackLead() {
  const track = useMutation(api.listingLeads.track);
  return useCallback((lead: Track) => {
    const visitor = visitorId();
    if (!visitor) return;
    const from = currentSource();
    void track({
      tenantSlug: TENANT, visitor, via: "web", ...lead,
      ...(from ? { source: from.source, medium: from.medium, ...(from.campaign ? { campaign: from.campaign } : {}) } : {}),
    }).catch(() => {});
  }, [track]);
}

/** Count a listing page view once per browser and day (the server also counts each visitor once a day). */
export function useListingView(kind: LeadListingKind, listingId: string | undefined) {
  const track = useTrackLead();
  useEffect(() => {
    if (!listingId) return;
    const store = storage();
    const key = `kadao_seen:${listingId}`;
    const today = manilaToday();
    if (store?.getItem(key) === today) return;
    store?.setItem(key, today);
    track({ kind, listingId, event: "view" });
  }, [kind, listingId, track]);
}
