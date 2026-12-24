import { RoleInviteShortcut } from "@/features/admin/role-invite-shortcut";
import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { FreePeoplePanel } from "@/features/admin/free-people";
import { DriversPanel } from "@/features/admin/drivers-panel";

export const metadata = { title: "Drivers | Kadao" };

export default function AdminDriversPage() {
  return (
    <AdminPanelPage section="Drivers" action={<RoleInviteShortcut role="driver">Invite driver</RoleInviteShortcut>}>
      <DriversPanel />
      <FreePeoplePanel kind="driver" />
    </AdminPanelPage>
  );
}
