import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { EmergencyNumbers } from "@/features/admin/emergency-numbers-form";
import { SettingsPanel } from "@/features/admin/settings-panel";

export const metadata = { title: "Settings | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Settings">
      <div className="space-y-6">
        <SettingsPanel />
        <EmergencyNumbers />
      </div>
    </AdminPanelPage>
  );
}
