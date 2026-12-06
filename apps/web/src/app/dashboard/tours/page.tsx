import { Suspense } from "react";
import Link from "next/link";

import { ToursPage } from "@/features/tourist/tours-page";
import { Loading } from "@/components/ui/loading";
import { PublicCatalogGate } from "@/features/site/public-catalog-gate";

export const instant = false;

export default function Page() {
  return <Suspense fallback={<Loading />}><PublicCatalogGate accountTenant service="tours" needsPricing needsTerminal fallback={<p role="status" className="rounded-card bg-white p-6 text-ink">Tour booking is currently unavailable. You can still browse <Link className="font-semibold underline" href="/dashboard/guides">local guides</Link>.</p>}><ToursPage /></PublicCatalogGate></Suspense>;
}
