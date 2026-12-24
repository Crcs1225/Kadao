import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { ReportsPanel } from "@/features/admin/reports-panel";

export const metadata = { title: "Safety reports | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Safety reports">
      <ReportsPanel kind="incident" />
    </AdminPanelPage>
  );
}
