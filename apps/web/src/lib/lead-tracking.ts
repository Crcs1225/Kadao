"use client";

import { api } from "@kadao/backend/api";
import { leadSource, NOT_A_SOURCE, SHARE_SOURCE, type ContactChannel, type LeadListingKind, type LeadSource } from "@kadao/core";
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

/**
 * Remember where this visit came from. Tagged links (UTM) always win; an outside site only fills in
 * when nothing is saved, and sign-in or payment pages never count, so returning from them keeps the
 * post or search that brought the tourist.
 */
export function captureSource() {
  const store = storage();
  if (!store) return;
  const params = new URLSearchParams(window.location.search);
  const tagged = params.has("utm_source");
  let referrer = document.referrer || null;
  try {
    if (referrer && NOT_A_SOURCE.test(new URL(referrer).hostname.toLowerCase())) referrer = null;
  } catch {
    referrer = null;
  }
  const from = leadSource({ source: params.get("utm_source"), medium: params.get("utm_medium"), campaign: params.get("utm_campaign") }, referrer, window.location.hostname);
  if (from.source === "direct") return;
  if (!tagged && currentSource()) return;
  store.setItem(SOURCE_KEY, JSON.stringify({ ...from, at: Date.now() }));
}

export function currentSource(): LeadSource | null {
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

/** Send one lead. Never throws: counting must not get in the tourist's way. Resolves true once counted. */
export function useTrackLead() {
  const track = useMutation(api.listingLeads.track);
  return useCallback(async (lead: Track) => {
    const visitor = visitorId();
    if (!visitor) return false;
    const from = currentSource();
    try {
      await track({
        tenantSlug: TENANT, visitor, via: "web", ...lead,
        ...(from ? { source: from.source, medium: from.medium, ...(from.campaign ? { campaign: from.campaign } : {}) } : {}),
      });
      return true;
    } catch {
      return false;
    }
  }, [track]);
}

/**
 * Count a listing page view once per browser, day and source (the server checks the same). The day
 * is only marked once the count went through, so a failed send is tried again next time.
 */
export function useListingView(kind: LeadListingKind, listingId: string | undefined) {
  const track = useTrackLead();
  useEffect(() => {
    if (!listingId) return;
    const store = storage();
    const key = `kadao_seen:${listingId}`;
    const mark = `${manilaToday()}|${currentSource()?.source ?? "direct"}`;
    if (store?.getItem(key) === mark) return;
    void track({ kind, listingId, event: "view" }).then((ok) => { if (ok) store?.setItem(key, mark); });
  }, [kind, listingId, track]);
}

/**
 * Count a visit from a shared link (G-01): `utm_source=tourist_share`, with the sharer's `ref` code when there is
 * one. Once per browser, listing and day; the server checks the same.
 */
export function useShareVisit(kind: "resort" | "restaurant" | "guide", listingId: string | undefined) {
  const visit = useMutation(api.shares.visit);
  useEffect(() => {
    if (!listingId) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("utm_source") !== SHARE_SOURCE) return;
    const visitor = visitorId();
    if (!visitor) return;
    const store = storage();
    const key = `kadao_shared:${listingId}`;
    const mark = manilaToday();
    if (store?.getItem(key) === mark) return;
    void visit({
      tenantSlug: TENANT, kind, listingId, visitor,
      ...(params.get("ref") ? { ref: params.get("ref")!.slice(0, 20) } : {}),
      ...(params.get("utm_medium") ? { medium: params.get("utm_medium")!.slice(0, 20) } : {}),
    }).then(() => store?.setItem(key, mark), () => undefined);
  }, [kind, listingId, visit]);
}
