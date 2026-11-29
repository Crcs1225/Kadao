import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { UsersPanel } from "@/features/admin/users-panel";

export const metadata = { title: "Users | Kadao" };
export const instant = false;

export default function Page() {
  return <AdminPanelPage section="Users"><UsersPanel /></AdminPanelPage>;
}
