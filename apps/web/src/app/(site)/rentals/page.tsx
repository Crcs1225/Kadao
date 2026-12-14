import type { Metadata } from "next";

import { ComingSoonPage } from "@/features/coming-soon/coming-soon-page";

export const metadata: Metadata = { alternates: { canonical: "/rentals" }, title: "Vehicle rentals (coming soon) · Kadao", description: "Rent a scooter, motorbike or car and drive yourself around Bolinao. Coming soon to Kadao." };

export default function Page() {
  return <ComingSoonPage service="rentals" />;
}
