import { Suspense } from "react";

import { BookRidePage } from "@/features/tourist/book-ride-page";
import { Loading } from "@/components/ui/loading";
import { PublicCatalogGate } from "@/features/site/public-catalog-gate";

export const instant = false;

export default function Page() {
  return <Suspense fallback={<Loading />}><PublicCatalogGate accountTenant service="rides" needsSettings needsTerminal fallback={<p role="status" className="rounded-card bg-white p-6 text-ink">Ride booking will open once the official fares and booking settings are ready.</p>}><BookRidePage /></PublicCatalogGate></Suspense>;
}
