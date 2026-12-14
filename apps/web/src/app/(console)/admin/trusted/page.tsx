import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { TrustedPanel } from "@/features/admin/trusted-panel";

export const metadata = { title: "Kadao Trusted | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Kadao Trusted">
      <TrustedPanel />
    </AdminPanelPage>
  );
}
