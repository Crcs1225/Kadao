import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { DriverFeeShares } from "@/features/admin/driver-fee-shares";
import { PayoutsPanel } from "@/features/admin/payouts-panel";

export const metadata = { title: "Payouts | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Payouts">
      <div className="space-y-6">
        <PayoutsPanel />
        <DriverFeeShares />
      </div>
    </AdminPanelPage>
  );
}
