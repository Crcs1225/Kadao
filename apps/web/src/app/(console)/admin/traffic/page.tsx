import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { TrafficPanel } from "@/features/admin/traffic-panel";

export const metadata = { title: "Visits we send | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Visits we send">
      <TrafficPanel />
    </AdminPanelPage>
  );
}
