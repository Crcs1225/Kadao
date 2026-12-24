import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { BugReportsPanel } from "@/features/admin/bug-reports-panel";

export const metadata = { title: "Bug reports | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Bug reports">
      <BugReportsPanel />
    </AdminPanelPage>
  );
}
