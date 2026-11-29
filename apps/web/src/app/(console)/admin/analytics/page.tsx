import { AdminAnalytics } from "@/features/admin/admin-analytics";
import { AdminPanelPage } from "@/features/admin/admin-panel-page";

export const metadata = { title: "Analytics | Kadao Admin" };

export default function Page() {
  return (
    <AdminPanelPage section="Analytics">
      <AdminAnalytics />
    </AdminPanelPage>
  );
}
