import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { ClaimDisputes } from "@/features/admin/claim-disputes";
import { ReportedChats } from "@/features/admin/reported-chats";
import { ReportsPanel } from "@/features/admin/reports-panel";

export const metadata = { title: "Complaints | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Complaints">
      <div className="space-y-6">
        <ClaimDisputes />
        <ReportsPanel kind="dispute" />
        <ReportedChats />
      </div>
    </AdminPanelPage>
  );
}
