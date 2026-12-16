import { Suspense } from "react";

import { BookRidePage } from "@/features/tourist/book-ride-page";
import { Loading } from "@/components/ui/loading";
import { PublicCatalogGate } from "@/features/site/public-catalog-gate";

export const instant = false;

export default function Page() {
  return <Suspense fallback={<Loading />}><PublicCatalogGate accountTenant service="rides"><BookRidePage /></PublicCatalogGate></Suspense>;
}
