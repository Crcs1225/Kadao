import { Suspense } from "react";

import { PageLoading } from "@/components/ui/loading";
import { BookingsPage } from "@/features/tourist/bookings-page";

export default function Page() {
  return (
    <Suspense fallback={<PageLoading />}>
      <BookingsPage />
    </Suspense>
  );
}
