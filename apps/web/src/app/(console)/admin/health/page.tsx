import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { PlatformHealth } from "@/features/admin/platform-health";

export const metadata = { title: "Platform Health | Kadao" };

export default function Page() {
  return <AdminPanelPage section="Platform Health"><PlatformHealth /></AdminPanelPage>;
}
