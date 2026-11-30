import { Suspense } from "react";

import { ToursPage } from "@/features/tourist/tours-page";
import { Loading } from "@/components/ui/loading";

export const instant = false;

export default function Page() {
  return <Suspense fallback={<Loading />}><ToursPage /></Suspense>;
}
