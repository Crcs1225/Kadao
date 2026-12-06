import { RoleInviteShortcut } from "@/features/admin/role-invite-shortcut";
import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { RestaurantsAdminPanel } from "@/features/admin/restaurants-admin-panel";

export const metadata = { title: "Restaurants | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Restaurants" action={<RoleInviteShortcut role="restaurant">Invite restaurant owner</RoleInviteShortcut>}>
      <RestaurantsAdminPanel />
    </AdminPanelPage>
  );
}
