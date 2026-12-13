import type { Metadata } from "next";
import { Suspense } from "react";

import { GuideProfilePage } from "@/features/site/guide-profile-page";
import { ListingJsonLd } from "@/features/site/listing-json-ld";
import { listingMetadata } from "@/lib/listing-seo";

const FALLBACK: Metadata = { title: "Local guide · Kadao", description: "An LGU-certified local guide in Bolinao: rates, reviews and open days." };

export async function generateMetadata({ params }: PageProps<"/guides/[guideId]">): Promise<Metadata> {
  return listingMetadata("guide", (await params).guideId, FALLBACK);
}

export default function Page({ params }: PageProps<"/guides/[guideId]">) {
  return <>
    <Suspense fallback={null}><ListingJsonLd kind="guide" id={params.then((p) => p.guideId)} /></Suspense>
    <GuideProfilePage />
  </>;
}
