import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import type { Metadata } from "next";

import { RestaurantsPage } from "@/features/site/restaurants-page";

export const instant = false;

export const metadata: Metadata = { alternates: { canonical: "/restaurants" },
  title: "Bolinao restaurants: where to eat · Kadao",
  description: "Where to eat in Bolinao, Pangasinan: local restaurants, cafes and grills, with menus and prices where the restaurant shares them.",
};

export default function Page() {
  return <PublicCatalogGate service="restaurants"><RestaurantsPage /></PublicCatalogGate>;
}
