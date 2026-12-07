import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { RideRatesPanel } from "@/features/admin/ride-rates-panel";

export const metadata = { title: "Ride Rates | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Ride Rates">
      <RideRatesPanel />
    </AdminPanelPage>
  );
}
