import { RoleInviteShortcut } from "@/features/admin/role-invite-shortcut";
import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { FreePeoplePanel } from "@/features/admin/free-people";
import { GuidesPanel } from "@/features/admin/guides-panel";

export const metadata = { title: "Guides | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Guides" action={<RoleInviteShortcut role="guide">Invite guide</RoleInviteShortcut>}>
      <GuidesPanel />
      <FreePeoplePanel kind="guide" />
    </AdminPanelPage>
  );
}
