import type { Metadata } from "next";

import { RefundsPage } from "@/features/site/legal-pages";

export const metadata: Metadata = { alternates: { canonical: "/refunds" }, title: "Refunds and cancellations · Kadao", description: "What happens to your money when you cancel a ride, stay, restaurant order or tour." };

export default function Page() {
  return <RefundsPage />;
}
