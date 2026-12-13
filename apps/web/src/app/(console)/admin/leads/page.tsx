import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { LeadsPanel } from "@/features/admin/leads-panel";

export const metadata = { title: "Access Requests | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Access Requests">
      <LeadsPanel />
    </AdminPanelPage>
  );
}
