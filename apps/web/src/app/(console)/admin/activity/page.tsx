import { ActivityLog } from "@/features/admin/activity-log";
import { AdminPanelPage } from "@/features/admin/admin-panel-page";

export const metadata = { title: "Activity Log | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Activity Log">
      <ActivityLog />
    </AdminPanelPage>
  );
}
