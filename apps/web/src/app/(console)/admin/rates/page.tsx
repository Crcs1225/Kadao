import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { RidePlaces } from "@/features/admin/ride-catalog-form";
import { RideRatesPanel } from "@/features/admin/ride-rates-panel";

export const metadata = { title: "Ride prices | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Ride prices">
      <RideRatesPanel />
      <RidePlaces />
    </AdminPanelPage>
  );
}
