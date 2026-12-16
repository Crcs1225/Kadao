import { Suspense } from "react";

import { ToursPage } from "@/features/tourist/tours-page";
import { Loading } from "@/components/ui/loading";
import { PublicCatalogGate } from "@/features/site/public-catalog-gate";

export const instant = false;

export default function Page() {
  return <Suspense fallback={<Loading />}><PublicCatalogGate accountTenant service="rides"><ToursPage /></PublicCatalogGate></Suspense>;
}
