import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { UserDetail } from "@/features/admin/users-panel";

export const metadata = { title: "User account | Kadao" };
export const instant = false;

export default function Page() {
  return <AdminPanelPage section="Users"><UserDetail /></AdminPanelPage>;
}
