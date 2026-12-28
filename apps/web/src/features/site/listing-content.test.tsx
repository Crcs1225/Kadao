// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { RestaurantDirectory, type Restaurant } from "@/features/restaurants/restaurant-directory";
import { StayDirectory, type Stay } from "@/features/resorts/stay-directory";

import { PublicCatalogGate } from "./public-catalog-gate";
import { ShareButton } from "./share-button";

type Paged = { results: unknown[]; status: "LoadingFirstPage" | "CanLoadMore" | "Exhausted"; loadMore: (n: number) => void };
const convex = vi.hoisted(() => ({ status: undefined as unknown, paged: {} as unknown }));
vi.mock("convex/react", () => ({
  useQuery: (_q: unknown, args: { tenantSlug?: string }) => (args?.tenantSlug ? convex.status : undefined),
  usePaginatedQuery: () => convex.paged,
  useMutation: () => vi.fn(),
  useConvexAuth: () => ({ isLoading: false, isAuthenticated: false }),
}));

const paged = (results: unknown[], status: Paged["status"], loadMore = vi.fn()) => { convex.paged = { results, status, loadMore } satisfies Paged; return loadMore; };
const restaurant = (n: number) => ({
  _id: `restaurant${n}`, name: `Kainan ${n}`, cuisine: "Seafood", description: "By the river", address: "Balingasay", openingHours: "",
  methods: [], acceptsEvents: false, dishes: 0, priceRange: null, photoUrl: null, trusted: false, verified: false,
}) as unknown as Restaurant;
const stay = (n: number) => ({
  _id: `stay${n}`, name: `Beach House ${n}`, description: "By the sea", rating: 0, tier: "unverified", trusted: false, canBookOnline: false,
  location: null, stayType: "resort", demoMedia: null, cover: null, kmFromTown: null, bookingsOpen: false,
}) as unknown as Stay;
const many = <T,>(n: number, of: (n: number) => T) => Array.from({ length: n }, (_, i) => of(i + 1));
const ready = { tenantReady: true, settingsReady: true, faresReady: true, services: { stays: true, restaurants: true } };

beforeEach(() => { convex.status = undefined; paged([], "LoadingFirstPage"); });
afterEach(cleanup);

it("sends every restaurant and its link in the page itself, before the browser connects", () => {
  const initial = many(30, restaurant);
  const html = renderToString(<PublicCatalogGate service="restaurants" hasContent><RestaurantDirectory basePath="/restaurants" initial={initial} /></PublicCatalogGate>);
  expect(html.match(/href="\/restaurants\/restaurant\d+"/g)).toHaveLength(30);
  expect(html).toContain("Kainan 30");
  expect(html).not.toContain("Loading");
});

it("sends every stay and its link in the page itself, before the browser connects", () => {
  const html = renderToString(<PublicCatalogGate service="stays" hasContent><StayDirectory publicPage initial={many(35, stay)} /></PublicCatalogGate>);
  expect(html.match(/href="\/resorts\/stay\d+"/g)).toHaveLength(35);
  expect(html).not.toContain("Loading");
});

it("still says it is loading when the server had nothing", () => {
  render(<PublicCatalogGate service="restaurants" hasContent={false}><RestaurantDirectory basePath="/restaurants" initial={null} /></PublicCatalogGate>);
  expect(screen.getByText("Loading availability")).toBeTruthy();
});

it("keeps the whole list while the live one catches up, then follows the live one", () => {
  const initial = many(30, restaurant);
  const page = () => <RestaurantDirectory basePath="/restaurants" initial={initial} />;
  const loadMore = paged(initial.slice(0, 12), "CanLoadMore");
  const view = render(page());
  expect(loadMore).toHaveBeenCalledWith(12);
  expect(screen.getAllByRole("link")).toHaveLength(30);
  // One was taken down since the server read the list.
  paged(initial.slice(1), "Exhausted");
  view.rerender(page());
  expect(screen.getAllByRole("link")).toHaveLength(29);
  expect(screen.queryByText("Kainan 1")).toBeNull();
});

it("closes the page when the live status says the service is closed", () => {
  convex.status = { ...ready, services: { stays: false } };
  render(<PublicCatalogGate service="stays" hasContent><StayDirectory publicPage initial={many(2, stay)} /></PublicCatalogGate>);
  expect(screen.queryByText("Beach House 1")).toBeNull();
  expect(screen.getByText(/coming soon/)).toBeTruthy();
});

it("draws the share button on the server, where there is no page address", () => {
  vi.stubGlobal("window", undefined);
  try {
    expect(renderToString(<ShareButton kind="resort" listingId="stay1" name="Beach House" />)).toContain("Share");
  } finally {
    vi.unstubAllGlobals();
  }
});
