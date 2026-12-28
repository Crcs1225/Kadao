import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import { PageLoading } from "@/components/ui/loading";
import type { Metadata } from "next";
import { Suspense } from "react";

import { ResortsPage } from "@/features/site/resorts-page";
import { staysContent } from "@/lib/listing-content";

export const instant = false;

export const metadata: Metadata = { alternates: { canonical: "/resorts" },
  title: "Bolinao resorts and places to stay · Kadao",
  description: "Beach resorts, hotels and transient houses in Bolinao, Pangasinan, with a Verified badge on those whose business permit Kadao checked.",
};

async function Listings() {
  const initial = await staysContent();
  return <PublicCatalogGate service="stays" hasContent={!!initial?.length}><ResortsPage initial={initial} /></PublicCatalogGate>;
}

export default function Page() {
  return <Suspense fallback={<PageLoading />}><Listings /></Suspense>;
}
