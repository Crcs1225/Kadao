import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { PayoutsPanel } from "@/features/admin/payouts-panel";

export const metadata = { title: "Payouts | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Payouts">
      <PayoutsPanel />
    </AdminPanelPage>
  );
}
