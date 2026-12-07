import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { PromoCredit } from "@/features/admin/promo-credit";
import { RefundsPanel } from "@/features/admin/refunds-panel";

export const metadata = { title: "Refunds | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Refunds">
      <div className="space-y-6">
        <RefundsPanel />
        <PromoCredit />
      </div>
    </AdminPanelPage>
  );
}
