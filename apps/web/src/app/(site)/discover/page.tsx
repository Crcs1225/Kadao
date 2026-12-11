import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import type { Metadata } from "next";

import { DiscoverPage } from "@/features/site/discover-page";

export const metadata: Metadata = { alternates: { canonical: "/discover" },
  title: "Discover Bolinao · Kadao",
  description: "Beaches, falls, caves and suggested day-ride routes in Bolinao, with the price of a private ride to each.",
};

export default function Page() {
  return <PublicCatalogGate><DiscoverPage /></PublicCatalogGate>;
}
