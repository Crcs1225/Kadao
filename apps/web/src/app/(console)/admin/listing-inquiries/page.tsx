import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { ListingInquiriesPanel } from "@/features/admin/listing-inquiries-panel";

export const metadata = { title: "Customer inquiries | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Customer inquiries">
      <ListingInquiriesPanel />
    </AdminPanelPage>
  );
}
