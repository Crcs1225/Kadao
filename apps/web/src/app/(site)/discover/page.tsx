import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import type { Metadata } from "next";

import { DiscoverPage } from "@/features/site/discover-page";

export const metadata: Metadata = { alternates: { canonical: "/discover" },
  title: "Bolinao tourist spots: beaches, falls and caves · Kadao",
  description: "Beaches, falls, caves and suggested day-ride routes in Bolinao, Pangasinan, with the price of a private ride to each.",
};

export default function Page() {
  return <PublicCatalogGate><DiscoverPage /></PublicCatalogGate>;
}
