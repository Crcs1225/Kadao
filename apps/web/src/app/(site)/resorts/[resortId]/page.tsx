import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import { PageLoading } from "@/components/ui/loading";
import type { Metadata } from "next";
import { Suspense } from "react";

import { StayDetail } from "@/features/resorts/stay-detail";
import { ListingJsonLd } from "@/features/site/listing-json-ld";
import { stayContent } from "@/lib/listing-content";
import { listingMetadata } from "@/lib/listing-seo";

export const instant = false;

const FALLBACK: Metadata = { title: "Stay in Bolinao · Kadao", description: "Explore a Bolinao stay, room options, availability and guest reviews on Kadao." };

export async function generateMetadata({ params }: PageProps<"/resorts/[resortId]">): Promise<Metadata> {
  return listingMetadata("resort", (await params).resortId, FALLBACK);
}

async function Listing({ id }: { id: Promise<string> }) {
  const initial = await stayContent(await id);
  return <PublicCatalogGate service="stays" hasContent={!!initial}><StayDetail initial={initial} /></PublicCatalogGate>;
}

export default function Page({ params }: PageProps<"/resorts/[resortId]">) {
  return <>
    <Suspense fallback={null}><ListingJsonLd kind="resort" id={params.then((p) => p.resortId)} /></Suspense>
    <Suspense fallback={<PageLoading />}><Listing id={params.then((p) => p.resortId)} /></Suspense>
  </>;
}
