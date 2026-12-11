import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { ApplicationsPanel } from "@/features/admin/applications-panel";
import { CreatePartnerForm } from "@/features/admin/create-partner-form";

export const metadata = { title: "Applications | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Applications" action={<CreatePartnerForm />}>
      <ApplicationsPanel />
    </AdminPanelPage>
  );
}
