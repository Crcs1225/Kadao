import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { ListingInquiriesPanel } from "@/features/admin/listing-inquiries-panel";

export const metadata = { title: "Listing Inquiries | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Listing Inquiries">
      <ListingInquiriesPanel />
    </AdminPanelPage>
  );
}
