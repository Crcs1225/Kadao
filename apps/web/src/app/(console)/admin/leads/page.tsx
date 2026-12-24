import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { LeadsPanel } from "@/features/admin/leads-panel";

export const metadata = { title: "Join requests | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Join requests">
      <LeadsPanel />
    </AdminPanelPage>
  );
}
