import type { Metadata } from "next";

import { RestaurantsPage } from "@/features/site/restaurants-page";

export const metadata: Metadata = {
  title: "Restaurants · Kadao",
  description: "Restaurants in Bolinao with their menus and prices.",
};

export default function Page() {
  return <RestaurantsPage />;
}
