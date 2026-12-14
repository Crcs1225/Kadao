import { Suspense } from "react";
import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { UsersPanel } from "@/features/admin/users-panel";

export const metadata = { title: "Users | Kadao" };
export const instant = false;

export default function Page({ searchParams }: PageProps<"/admin/users">) {
  return <AdminPanelPage section="Users">
    <Suspense fallback={<p role="status">Loading users...</p>}><UsersWithInvitation searchParams={searchParams} /></Suspense>
  </AdminPanelPage>;
}

async function UsersWithInvitation({ searchParams }: Pick<PageProps<"/admin/users">, "searchParams">) {
  const { inviteRole, claim } = await searchParams;
  const requested = inviteRole === "driver" || inviteRole === "guide" || inviteRole === "resort" || inviteRole === "restaurant"
    ? inviteRole : undefined;
  // A free listing to hand over (from the Resorts or Restaurants page): the invite form starts with it chosen.
  const claimId = (requested === "resort" || requested === "restaurant") && typeof claim === "string" && /^[\w;-]{1,64}$/.test(claim) ? claim : undefined;
  return <UsersPanel key={`${requested ?? "directory"}:${claimId ?? ""}`} inviteRole={requested} inviteClaim={claimId} />;
}
