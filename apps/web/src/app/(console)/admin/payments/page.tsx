import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { ManualPaymentsPanel, QrAccountsPanel } from "@/features/admin/manual-payments";

export const metadata = { title: "Payments | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Payments">
      <div className="space-y-6">
        <ManualPaymentsPanel />
        <QrAccountsPanel />
      </div>
    </AdminPanelPage>
  );
}
