import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import { PageLoading } from "@/components/ui/loading";
import type { Metadata } from "next";
import { Suspense } from "react";

import { RestaurantsPage } from "@/features/site/restaurants-page";
import { restaurantsContent } from "@/lib/listing-content";

export const instant = false;

export const metadata: Metadata = { alternates: { canonical: "/restaurants" },
  title: "Bolinao restaurants: where to eat · Kadao",
  description: "Where to eat in Bolinao, Pangasinan: local restaurants, cafes and grills, with menus and prices where the restaurant shares them.",
};

async function Listings() {
  const initial = await restaurantsContent();
  return <PublicCatalogGate service="restaurants" hasContent={!!initial?.length}><RestaurantsPage initial={initial} /></PublicCatalogGate>;
}

export default function Page() {
  return <Suspense fallback={<PageLoading />}><Listings /></Suspense>;
}
