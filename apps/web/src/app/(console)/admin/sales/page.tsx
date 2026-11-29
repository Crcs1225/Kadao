import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { SalesPanel } from "@/features/admin/sales-panel";

export const metadata = { title: "Sales | Kadao" };
// Wait for Convex Auth to read the request's session before rendering sales data.
export const instant = false;

export default function Page() {
  return (
    <AdminPanelPage section="Sales">
      <SalesPanel />
    </AdminPanelPage>
  );
}
