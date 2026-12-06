import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import type { Metadata } from "next";

import { StayDetail } from "@/features/resorts/stay-detail";

export const instant = false;
export const metadata: Metadata = { title: "Stay in Bolinao ? Kadao", description: "Explore a Bolinao stay, room options, availability and guest reviews on Kadao." };

export default function Page() {
  return <PublicCatalogGate service="stays"><StayDetail /></PublicCatalogGate>;
}
