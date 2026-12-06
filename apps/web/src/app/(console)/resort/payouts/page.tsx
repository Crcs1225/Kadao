import { RestaurantPayouts } from "@/features/restaurants/restaurant-payouts";

export const metadata = { title: "Payouts | Resort | Kadao" };

/** The resort's deposits from completed stays, payouts and payout account (same statement as restaurants). */
export default function Page() {
  return <RestaurantPayouts />;
}
