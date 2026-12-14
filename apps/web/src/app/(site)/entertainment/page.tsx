import type { Metadata } from "next";

import { ComingSoonPage } from "@/features/coming-soon/coming-soon-page";

export const metadata: Metadata = { alternates: { canonical: "/entertainment" }, title: "Live music and events (coming soon) · Kadao", description: "Book local bands and find live music and events around Bolinao. Coming soon to Kadao." };

export default function Page() {
  return <ComingSoonPage service="entertainment" />;
}
