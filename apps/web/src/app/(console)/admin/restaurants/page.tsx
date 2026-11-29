import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { RestaurantsAdminPanel } from "@/features/admin/restaurants-admin-panel";

export const metadata = { title: "Restaurants | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Restaurants">
      <RestaurantsAdminPanel />
    </AdminPanelPage>
  );
}
