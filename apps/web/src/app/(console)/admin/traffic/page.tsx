import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { TrafficPanel } from "@/features/admin/traffic-panel";

export const metadata = { title: "Traffic We Send | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Traffic We Send">
      <TrafficPanel />
    </AdminPanelPage>
  );
}
