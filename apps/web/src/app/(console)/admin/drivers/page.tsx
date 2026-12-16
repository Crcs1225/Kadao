import { RoleInviteShortcut } from "@/features/admin/role-invite-shortcut";
import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { FreePeoplePanel } from "@/features/admin/free-people";
import { DriversPanel } from "@/features/admin/drivers-panel";

export const metadata = { title: "Driver Queue | Kadao" };

export default function AdminDriversPage() {
  return (
    <AdminPanelPage section="Driver Queue" action={<RoleInviteShortcut role="driver">Invite driver</RoleInviteShortcut>}>
      <DriversPanel />
      <FreePeoplePanel kind="driver" />
    </AdminPanelPage>
  );
}
