import { RestaurantConsole } from "@/features/restaurants/restaurant-console";

export const metadata = { title: "Menu | Restaurant | Kadao" };

export default function Page() {
  return <RestaurantConsole section="menu" />;
}
