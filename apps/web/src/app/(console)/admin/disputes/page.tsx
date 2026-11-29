import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { ReportsPanel } from "@/features/admin/reports-panel";

export const metadata = { title: "Disputes | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Disputes">
      <ReportsPanel kind="dispute" />
    </AdminPanelPage>
  );
}
