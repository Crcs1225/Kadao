import { RestaurantConsole } from "@/features/restaurants/restaurant-console";

export const metadata = { title: "Orders | Restaurant | Kadao" };

export default function Page() {
  return <RestaurantConsole section="orders" />;
}
