import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { GuidesPanel } from "@/features/admin/guides-panel";

export const metadata = { title: "Guides | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Guides">
      <GuidesPanel />
    </AdminPanelPage>
  );
}
