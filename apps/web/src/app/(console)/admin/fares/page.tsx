import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { FaresPanel } from "@/features/admin/fares-panel";

export const metadata = { title: "Fare Management | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Fare Management">
      <FaresPanel />
    </AdminPanelPage>
  );
}
