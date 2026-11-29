import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { DriversPanel } from "@/features/admin/drivers-panel";

export const metadata = { title: "Driver Queue | Kadao" };

export default function AdminDriversPage() {
  return (
    <AdminPanelPage section="Driver Queue">
      <DriversPanel />
    </AdminPanelPage>
  );
}
