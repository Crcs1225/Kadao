import { PageHeader } from "@/components/ui/console-ui";
import { RestaurantPayouts } from "@/features/restaurants/restaurant-payouts";

export const metadata = { title: "Payouts | Guide | Kadao" };

/** The guide's share of late-cancelled tours, payouts and payout account (same statement as businesses, decided 2026-12-11). */
export default function Page() {
  return (
    <div className="space-y-6">
      <PageHeader title="Payouts" summary="What you earned from tours, what is waiting and what Kadao sent to your account." />
      <RestaurantPayouts />
    </div>
  );
}
