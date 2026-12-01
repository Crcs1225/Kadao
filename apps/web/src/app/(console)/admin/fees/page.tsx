import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { FeesPanel } from "@/features/admin/fees-panel";

export const metadata = { title: "Kadao fees | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Kadao Fees">
      <FeesPanel />
    </AdminPanelPage>
  );
}
