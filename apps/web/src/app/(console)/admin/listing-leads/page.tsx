import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { ListingLeadsPanel } from "@/features/admin/listing-leads-panel";

export const metadata = { title: "Places to invite | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Places to invite">
      <ListingLeadsPanel />
    </AdminPanelPage>
  );
}
