import { Suspense } from "react";

import { ToursPage } from "@/features/tourist/tours-page";

export const instant = false;

export default function Page() {
  return <Suspense fallback={<p role="status" className="text-muted">Loading...</p>}><ToursPage /></Suspense>;
}
