import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { WeeklyReport } from "@/features/admin/weekly-report";

export const metadata = { title: "Weekly Report | Kadao Admin" };

export default function Page() {
  return (
    <AdminPanelPage section="Weekly Report">
      <WeeklyReport />
    </AdminPanelPage>
  );
}
