import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import { RestaurantOrderPage } from "@/features/tourist/restaurant-pages";

export const instant = false;

export const metadata = { title: "Pre-order | Kadao" };

export default function Page() {
  return <PublicCatalogGate accountTenant service="restaurants"><RestaurantOrderPage /></PublicCatalogGate>;
}
