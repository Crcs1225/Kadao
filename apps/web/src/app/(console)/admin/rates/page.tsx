import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { RideCatalogForm } from "@/features/admin/ride-catalog-form";
import { RideRatesPanel } from "@/features/admin/ride-rates-panel";

export const metadata = { title: "Ride Rates | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Ride Rates">
      <RideRatesPanel />
      <RideCatalogForm />
    </AdminPanelPage>
  );
}
