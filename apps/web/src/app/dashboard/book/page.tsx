import { Suspense } from "react";

import { BookRidePage } from "@/features/tourist/book-ride-page";

export const instant = false;

export default function Page() {
  return <Suspense fallback={<p role="status" className="text-muted">Loading...</p>}><BookRidePage /></Suspense>;
}
