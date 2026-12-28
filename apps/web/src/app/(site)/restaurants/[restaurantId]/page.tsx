import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import { PageLoading } from "@/components/ui/loading";
import type { Metadata } from "next";
import { Suspense } from "react";

import { ListingJsonLd } from "@/features/site/listing-json-ld";
import { RestaurantMenuPage } from "@/features/site/restaurants-page";
import { restaurantContent } from "@/lib/listing-content";
import { listingMetadata } from "@/lib/listing-seo";

export const instant = false;

const FALLBACK: Metadata = { title: "Restaurant menu · Kadao", description: "A Bolinao restaurant's menu and prices on Kadao." };

export async function generateMetadata({ params }: PageProps<"/restaurants/[restaurantId]">): Promise<Metadata> {
  return listingMetadata("restaurant", (await params).restaurantId, FALLBACK);
}

async function Listing({ id }: { id: Promise<string> }) {
  const initial = await restaurantContent(await id);
  return <PublicCatalogGate service="restaurants" hasContent={!!initial}><RestaurantMenuPage initial={initial} /></PublicCatalogGate>;
}

export default function Page({ params }: PageProps<"/restaurants/[restaurantId]">) {
  return <>
    <Suspense fallback={null}><ListingJsonLd kind="restaurant" id={params.then((p) => p.restaurantId)} /></Suspense>
    <Suspense fallback={<PageLoading />}><Listing id={params.then((p) => p.restaurantId)} /></Suspense>
  </>;
}
