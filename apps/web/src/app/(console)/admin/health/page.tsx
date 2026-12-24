import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { PlatformHealth } from "@/features/admin/platform-health";

export const metadata = { title: "System check | Kadao" };

export default function Page() {
  return <AdminPanelPage section="System check"><PlatformHealth /></AdminPanelPage>;
}
