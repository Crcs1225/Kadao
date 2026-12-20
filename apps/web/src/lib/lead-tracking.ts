"use client";

import { api } from "@kadao/backend/api";
import { leadSource, NOT_A_SOURCE, SHARE_SOURCE, type ContactChannel, type LeadListingKind, type LeadSource } from "@kadao/core";
import { useMutation } from "convex/react";
import { useCallback, useEffect, useSyncExternalStore } from "react";

import { manilaToday } from "@/lib/format";
import { TENANT } from "@/lib/tenant";

/**
 * Free-listing leads (decided 2026-12-13): where a visit came from (UTM tags or the referring site),
 * After opt-in, attribution and a random browser identifier expire after 30 days.
 */

const VISITOR_KEY = "kadao_visitor";
const SOURCE_KEY = "kadao_source";
const SOURCE_DAYS = 30;
const TTL = SOURCE_DAYS * 86_400_000;
const CONSENT = "kadao_analytics_v1";
const CHANGE = "kadao-analytics-change";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function choice() {
  const value = storage()?.getItem(CONSENT);
  return value === "allow" || value === "decline" ? value : null;
}

function clearAttribution(store: Storage) {
  for (const key of Object.keys(store)) {
    if (key === VISITOR_KEY || key === SOURCE_KEY || key.startsWith("kadao_seen:") || key.startsWith("kadao_shared:")) {
      store.removeItem(key);
    }
  }
}

export function setAnalyticsChoice(value: "allow" | "decline") {
  const store = storage();
  if (!store) return;
  if (value === "decline") clearAttribution(store);
  store.setItem(CONSENT, value);
  if (value === "allow") {
    captureSource();
    visitorId();
  }
  window.dispatchEvent(new Event(CHANGE));
}

function subscribe(listener: () => void) {
  window.addEventListener(CHANGE, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHANGE, listener);
    window.removeEventListener("storage", listener);
  };
}

export function useAnalyticsChoice() {
  return useSyncExternalStore(subscribe, choice, () => null);
}

function visitorId(): string | null {
  const store = storage();
  if (!store || choice() !== "allow") return null;
  const [existing, expires] = (store.getItem(VISITOR_KEY) ?? "").split(":");
  if (existing && /^[a-z0-9]{16,40}$/.test(existing) && Number(expires) > Date.now()) return existing;
  const id = crypto.randomUUID().replaceAll("-", "");
  store.setItem(VISITOR_KEY, `${id}:${Date.now() + TTL}`);
  return id;
}

export function guideClickKey(destination: string) {
  const visitor = visitorId();
  if (!visitor) return null;
  const store = storage();
  const key = `kadao_seen:guide:${destination}`;
  const mark = `${visitor}:${manilaToday()}`;
  if (!store || store.getItem(key) === mark) return null;
  store.setItem(key, mark);
  return () => { if (store.getItem(key) === mark) store.removeItem(key); };
}

/**
 * Remember where this visit came from. Tagged links (UTM) always win; an outside site only fills in
 * when nothing is saved, and sign-in or payment pages never count, so returning from them keeps the
 * post or search that brought the tourist.
 */
function captureSource() {
  const store = storage();
  if (!store || choice() !== "allow") return;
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
  if (choice() !== "allow") return null;
  try {
    const saved = JSON.parse(storage()?.getItem(SOURCE_KEY) ?? "null") as (LeadSource & { at: number }) | null;
    if (!saved || typeof saved.source !== "string" || !Number.isFinite(saved.at)) return null;
    if (Date.now() - saved.at >= TTL) {
      storage()?.removeItem(SOURCE_KEY);
      return null;
    }
    return { source: saved.source, medium: saved.medium, campaign: saved.campaign };
  } catch {
    return null;
  }
}

export function guideAttribution(): LeadSource | undefined {
  if (choice() !== "allow") return undefined;
  captureSource();
  return currentSource() ?? { source: "direct", medium: "none", campaign: null };
}

/** Runs once per page load from the root layout. */
export function SourceCapture() {
  useEffect(() => {
    const store = storage();
    if (!store) return;
    if (choice() !== "allow") {
      clearAttribution(store);
      return;
    }
    const [, expires] = (store.getItem(VISITOR_KEY) ?? "").split(":");
    if (!(Number(expires) > Date.now())) clearAttribution(store);
    captureSource();
    visitorId();
  }, []);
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
  const analytics = useAnalyticsChoice();
  useEffect(() => {
    if (!listingId || analytics !== "allow") return;
    captureSource();
    const store = storage();
    const key = `kadao_seen:${listingId}`;
    const mark = `${manilaToday()}|${currentSource()?.source ?? "direct"}`;
    if (store?.getItem(key) === mark) return;
    void track({ kind, listingId, event: "view" }).then((ok) => { if (ok && choice() === "allow") store?.setItem(key, mark); });
  }, [kind, listingId, track, analytics]);
}

/**
 * Count a visit from a shared link (G-01): `utm_source=tourist_share`, with the sharer's `ref` code when there is
 * one. Once per browser, listing and day; the server checks the same.
 */
export function useShareVisit(kind: "resort" | "restaurant" | "guide", listingId: string | undefined) {
  const visit = useMutation(api.shares.visit);
  const analytics = useAnalyticsChoice();
  useEffect(() => {
    if (!listingId || analytics !== "allow") return;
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
    }).then(() => { if (choice() === "allow") store?.setItem(key, mark); }, () => undefined);
  }, [kind, listingId, visit, analytics]);
}
