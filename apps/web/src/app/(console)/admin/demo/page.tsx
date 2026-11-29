import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { DemoPanel } from "@/features/admin/demo-panel";

export const metadata = { title: "Demo Data | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Demo Data">
      <DemoPanel />
    </AdminPanelPage>
  );
}
