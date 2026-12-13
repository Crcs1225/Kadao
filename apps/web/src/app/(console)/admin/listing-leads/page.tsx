import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { ListingLeadsPanel } from "@/features/admin/listing-leads-panel";

export const metadata = { title: "Listing Leads | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Listing Leads">
      <ListingLeadsPanel />
    </AdminPanelPage>
  );
}
