import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import type { Metadata } from "next";

import { RestaurantMenuPage } from "@/features/site/restaurants-page";

export const instant = false;

export const metadata: Metadata = { title: "Restaurant menu · Kadao", description: "A Bolinao restaurant's menu and prices on Kadao." };

export default function Page() {
  return <PublicCatalogGate service="restaurants"><RestaurantMenuPage /></PublicCatalogGate>;
}
