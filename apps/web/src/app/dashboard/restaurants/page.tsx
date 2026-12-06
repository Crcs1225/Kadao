import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import { RestaurantsBrowsePage } from "@/features/tourist/restaurant-pages";

export const instant = false;

export const metadata = { title: "Restaurants | Kadao" };

export default function Page() {
  return <PublicCatalogGate accountTenant service="restaurants"><RestaurantsBrowsePage /></PublicCatalogGate>;
}
