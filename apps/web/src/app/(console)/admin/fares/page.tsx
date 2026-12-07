import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { FaresPanel } from "@/features/admin/fares-panel";

export const metadata = { title: "Older TODA Fares | Kadao" };

/** Older TODA fare tables (before private charters, 2026-12-07); kept for past bookings and resort pick-ups. */

export default function Page() {
  return (
    <AdminPanelPage section="Ride Rates">
      <FaresPanel />
    </AdminPanelPage>
  );
}
