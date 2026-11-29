import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { RefundsPanel } from "@/features/admin/refunds-panel";

export const metadata = { title: "Refunds | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Refunds">
      <RefundsPanel />
    </AdminPanelPage>
  );
}
