import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import type { Metadata } from "next";

import { DiscoverPage } from "@/features/site/discover-page";

export const metadata: Metadata = { alternates: { canonical: "/discover" },
  title: "Discover Bolinao · Kadao",
  description: "Beaches, falls, caves and tour packages in Bolinao, with the official TODA fare to each.",
};

export default function Page() {
  return <PublicCatalogGate needsPricing><DiscoverPage /></PublicCatalogGate>;
}
