import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { BlogPanel } from "@/features/admin/blog-panel";

export const metadata = { title: "Blog | Kadao" };

export default function Page() {
  return (
    <AdminPanelPage section="Blog">
      <BlogPanel />
    </AdminPanelPage>
  );
}
