import { Suspense } from "react";

import { BookRidePage } from "@/features/tourist/book-ride-page";
import { Loading } from "@/components/ui/loading";

export const instant = false;

export default function Page() {
  return <Suspense fallback={<Loading />}><BookRidePage /></Suspense>;
}
