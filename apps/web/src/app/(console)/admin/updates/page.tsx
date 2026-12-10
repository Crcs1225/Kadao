import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { TouristUpdatesPage } from "@/features/tourist/tourist-updates-page";

export const metadata = { title: "Updates | Kadao" };

/** What needs an admin: SOS, payments to confirm, applications, refunds. */
export default function Page() {
  return (
    <AdminPanelPage section="Updates">
      <TouristUpdatesPage bookingLinks={false} heading={false} />
    </AdminPanelPage>
  );
}
