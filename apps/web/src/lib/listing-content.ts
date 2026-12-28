import "server-only";

import { api } from "@kadao/backend/api";
import { fetchQuery } from "convex/nextjs";
import { cacheLife } from "next/cache";
import { connection } from "next/server";

import { manilaToday } from "@/lib/format";
import { plausibleId } from "@/lib/listing-seo";
import { safely } from "@/lib/server-data";
import { TENANT } from "@/lib/tenant";

/**
 * What the public stay and restaurant pages show before the browser connects to Convex, so visitors and search engines
 * get the names, descriptions and links in the page itself. The same queries as the live screens, read without an
 * account and cached for a few minutes; the live answer replaces it at once.
 */

/** Far above the town's listings. A longer town shows the rest once the page is live. */
const MAX_PAGES = 10;

async function allPages<T>(load: (cursor: string | null) => Promise<{ page: T[]; isDone: boolean; continueCursor: string }>) {
  const rows: T[] = [];
  let cursor: string | null = null;
  for (let n = 0; n < MAX_PAGES; n++) {
    const result = await load(cursor);
    rows.push(...result.page);
    if (result.isDone) break;
    cursor = result.continueCursor;
  }
  return rows;
}

async function cachedRestaurants() {
  "use cache";
  cacheLife("minutes");
  return await allPages((cursor) => fetchQuery(api.restaurants.list, { tenantSlug: TENANT, paginationOpts: { numItems: 24, cursor } }));
}

async function cachedStays(onDate: string) {
  "use cache";
  cacheLife("minutes");
  return await allPages((cursor) => fetchQuery(api.catalog.resortDirectory, { tenantSlug: TENANT, onDate, paginationOpts: { numItems: 30, cursor } }));
}

async function cachedRestaurant(restaurantId: string) {
  "use cache";
  cacheLife("minutes");
  return await fetchQuery(api.restaurants.get, { tenantSlug: TENANT, restaurantId });
}

async function cachedStay(resortId: string, onDate: string) {
  "use cache";
  cacheLife("minutes");
  return await fetchQuery(api.resorts.get, { resortId, onDate });
}

/**
 * Read when a visitor asks, not during the build: today's date is part of the answer, and a build without the backend
 * would keep "nothing" in the page. These pages render per visit anyway (AuthBoundary), and the answers are cached.
 */
async function onVisit<T>(load: () => Promise<T>, what: string) {
  await connection();
  return await safely(load, what);
}

export const restaurantsContent = () => onVisit(cachedRestaurants, "restaurant list");
export const staysContent = () => onVisit(() => cachedStays(manilaToday()), "stay list");
export const restaurantContent = async (id: string) => (plausibleId(id) ? await onVisit(() => cachedRestaurant(id), "restaurant page") : null);
export const stayContent = async (id: string) => (plausibleId(id) ? await onVisit(() => cachedStay(id, manilaToday()), "stay page") : null);
