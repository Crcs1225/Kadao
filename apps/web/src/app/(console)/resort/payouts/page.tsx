import { PageHeader } from "@/components/ui/console-ui";
import { RestaurantPayouts } from "@/features/restaurants/restaurant-payouts";

export const metadata = { title: "Payouts | Resort | Kadao" };

/** The resort's deposits from completed stays, payouts and payout account (same statement as restaurants). */
export default function Page() {
  return (
    <div className="space-y-6">
      <PageHeader title="Payouts" summary="What you earned from stays, what is waiting and what Kadao sent to your account." />
      <RestaurantPayouts />
    </div>
  );
}
