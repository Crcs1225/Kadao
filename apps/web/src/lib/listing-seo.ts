import "server-only";

import { api } from "@kadao/backend/api";
import { formatPeso } from "@kadao/core";
import { fetchQuery } from "convex/nextjs";
import type { Metadata } from "next";
import { cacheLife } from "next/cache";

import { publicSiteUrl } from "@/lib/site-url";
import { TENANT } from "@/lib/tenant";

export type ListingKind = "resort" | "restaurant" | "guide";
type Listing = NonNullable<Awaited<ReturnType<typeof fetchListing>>>;

const PATH: Record<ListingKind, string> = { resort: "/resorts", restaurant: "/restaurants", guide: "/guides" };
const STAY_LABEL = { resort: "Resort", hotel: "Hotel", transient: "Transient house" } as const;

/** A Convex id from the URL: anything else never reaches the backend. */
export const plausibleId = (id: string) => /^[a-z0-9]{10,64}$/.test(id);

/** Cached for an hour. Throws when the backend cannot answer, so a failure is never cached. */
async function cachedListing(kind: ListingKind, id: string) {
  "use cache";
  cacheLife("hours");
  return await fetchQuery(api.seo.listing, { tenantSlug: TENANT, kind, id });
}

async function cachedSitemap() {
  "use cache";
  cacheLife("hours");
  return await fetchQuery(api.seo.sitemap, { tenantSlug: TENANT });
}

/** The listing's public facts, or null (not listed, or the backend is down: the page keeps its generic text). */
async function fetchListing(kind: ListingKind, id: string) {
  if (!process.env.NEXT_PUBLIC_CONVEX_URL || !plausibleId(id)) return null;
  try {
    return await cachedListing(kind, id);
  } catch (error) {
    console.error("listing search data unavailable", error);
    return null;
  }
}

/** The listing pages for the sitemap, refreshed hourly. Null when the backend cannot be reached. */
export async function sitemapListings() {
  if (!process.env.NEXT_PUBLIC_CONVEX_URL) return null;
  try {
    return await cachedSitemap();
  } catch (error) {
    console.error("sitemap listings unavailable", error);
    return null;
  }
}

export const listingPath = (kind: ListingKind, id: string) => `${PATH[kind]}/${id}`;

/** One line for search results: the listing's own words, cut at a word near 155 characters. */
function summary(text: string, fallback: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return fallback;
  if (clean.length <= 155) return clean;
  const cut = clean.slice(0, 154);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 100 ? cut.lastIndexOf(" ") : 154)}…`;
}

function titleOf(l: Listing) {
  if (l.kind === "resort") return `${l.name} · ${STAY_LABEL[l.stayType ?? "resort"]} in Bolinao`;
  if (l.kind === "restaurant") return `${l.name} · Restaurant in Bolinao`;
  return `${l.name} · Local guide in Bolinao`;
}

function fallbackDescription(l: Listing) {
  if (l.kind === "resort") return `Rooms, prices and guest reviews for ${l.name} in Bolinao, on Kadao.`;
  if (l.kind === "restaurant") return `Menu, prices and opening hours for ${l.name} in Bolinao, on Kadao.`;
  return `Rates, reviews and open days for ${l.name}, a local guide in Bolinao, on Kadao.`;
}

/** Title, description, canonical link and share preview for one listing; the generic text when it is not listed. */
export async function listingMetadata(kind: ListingKind, id: string, fallback: Metadata): Promise<Metadata> {
  const l = await fetchListing(kind, id);
  if (!l) return fallback;
  const title = `${titleOf(l)} · Kadao`;
  const description = summary(l.description, fallbackDescription(l));
  const images = l.image ? [{ url: l.image, alt: l.name }] : undefined;
  return {
    title, description,
    alternates: { canonical: listingPath(kind, id) },
    openGraph: { type: "website", siteName: "Kadao", title, description, url: listingPath(kind, id), ...(images ? { images } : {}) },
    twitter: { card: images ? "summary_large_image" : "summary", title, description, ...(images ? { images: images.map((i) => i.url) } : {}) },
  };
}

/** schema.org data Google reads for a business card in results (name, address, rating, price range). */
export async function listingJsonLd(kind: ListingKind, id: string) {
  const l = await fetchListing(kind, id);
  if (!l) return null;
  const site = publicSiteUrl();
  const url = site ? new URL(listingPath(kind, id), site).toString() : undefined;
  const town = { "@type": "PostalAddress", addressLocality: "Bolinao", addressRegion: "Pangasinan", addressCountry: "PH" };
  const rating = l.rating ? { "@type": "AggregateRating", ratingValue: Number(l.rating.value.toFixed(1)), reviewCount: l.rating.count, bestRating: 5, worstRating: 1 } : undefined;
  const priceRange = l.priceFrom ? (l.priceTo && l.priceTo !== l.priceFrom ? `${formatPeso(l.priceFrom)}–${formatPeso(l.priceTo)}` : formatPeso(l.priceFrom)) : undefined;
  if (l.kind === "guide") {
    return {
      "@context": "https://schema.org", "@type": "Person", name: l.name, description: summary(l.description, fallbackDescription(l)),
      jobTitle: "Local tour guide", url, workLocation: { "@type": "Place", name: "Bolinao, Pangasinan", address: town },
      ...(l.category ? { knowsAbout: l.category } : {}),
    };
  }
  const type = l.kind === "restaurant" ? "Restaurant" : l.stayType === "hotel" ? "Hotel" : l.stayType === "transient" ? "LodgingBusiness" : "Resort";
  return {
    "@context": "https://schema.org", "@type": type, name: l.name, description: summary(l.description, fallbackDescription(l)), url,
    ...(l.image ? { image: l.image } : {}),
    address: l.address ? { ...town, streetAddress: l.address } : town,
    ...(l.phone ? { telephone: l.phone } : {}),
    ...(l.category && l.kind === "restaurant" ? { servesCuisine: l.category } : {}),
    ...(l.location ? { geo: { "@type": "GeoCoordinates", latitude: l.location.lat, longitude: l.location.lng } } : {}),
    ...(rating ? { aggregateRating: rating } : {}),
    ...(priceRange ? { priceRange } : {}),
  };
}
