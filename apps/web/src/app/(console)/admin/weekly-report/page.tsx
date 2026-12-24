import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { WeeklyReport } from "@/features/admin/weekly-report";

export const metadata = { title: "Weekly report | Kadao Admin" };

export default function Page() {
  return (
    <AdminPanelPage section="Weekly report">
      <WeeklyReport />
    </AdminPanelPage>
  );
}
