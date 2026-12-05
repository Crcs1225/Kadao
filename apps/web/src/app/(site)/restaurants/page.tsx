import type { Metadata } from "next";

import { RestaurantsPage } from "@/features/site/restaurants-page";

export const instant = false;

export const metadata: Metadata = { alternates: { canonical: "/restaurants" },
  title: "Restaurants · Kadao",
  description: "Restaurants in Bolinao with their menus and prices.",
};

export default function Page() {
  return <RestaurantsPage />;
}
