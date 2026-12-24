import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { DemoPanel } from "@/features/admin/demo-panel";

export const metadata = { title: "Demo data | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Demo data">
      <DemoPanel />
    </AdminPanelPage>
  );
}
