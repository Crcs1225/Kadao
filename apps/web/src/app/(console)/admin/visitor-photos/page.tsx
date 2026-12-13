import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { SpotPhotoQueue } from "@/features/admin/spot-photo-queue";

export const metadata = { title: "Visitor Photos | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Visitor Photos">
      <SpotPhotoQueue />
    </AdminPanelPage>
  );
}
