import { Suspense } from "react";
import Link from "next/link";

import { ToursPage } from "@/features/tourist/tours-page";
import { Loading } from "@/components/ui/loading";
import { PublicCatalogGate } from "@/features/site/public-catalog-gate";

export const instant = false;

export default function Page() {
  return <Suspense fallback={<Loading />}><PublicCatalogGate accountTenant service="rides" needsPricing fallback={<p role="status" className="rounded-card bg-white p-6 text-ink">Day rides are currently unavailable. You can still browse <Link className="font-semibold underline" href="/dashboard/guides">local guides</Link>.</p>}><ToursPage /></PublicCatalogGate></Suspense>;
}
