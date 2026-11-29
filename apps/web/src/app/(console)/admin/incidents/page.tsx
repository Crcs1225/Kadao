import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { ReportsPanel } from "@/features/admin/reports-panel";

export const metadata = { title: "Incidents | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Incidents">
      <ReportsPanel kind="incident" />
    </AdminPanelPage>
  );
}
