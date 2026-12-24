import { RoleInviteShortcut } from "@/features/admin/role-invite-shortcut";
import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { ResortsPanel } from "@/features/admin/resorts-panel";

export const metadata = { title: "Stays | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Stays" action={<RoleInviteShortcut role="resort">Invite resort owner</RoleInviteShortcut>}>
      <ResortsPanel />
    </AdminPanelPage>
  );
}
