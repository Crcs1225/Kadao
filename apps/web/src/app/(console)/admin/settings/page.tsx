import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { SettingsPanel } from "@/features/admin/settings-panel";

export const metadata = { title: "Settings | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Settings">
      <SettingsPanel />
    </AdminPanelPage>
  );
}
