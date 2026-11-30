import type { Metadata } from "next";

import { RiderPage } from "@/features/restaurants/rider-page";

export const metadata: Metadata = { title: "Delivery | Kadao", robots: { index: false, follow: false } };

export default function Page() {
  return <RiderPage />;
}
