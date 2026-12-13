import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { DataConsole } from "@/features/admin/data-console";

export const metadata = { title: "Data Console | Kadao" };

/** Super admin only: the proxy refuses other roles and every query checks `data:browse`. */
export default function Page() {
  return (
    <AdminPanelPage section="Data Console">
      <DataConsole />
    </AdminPanelPage>
  );
}
