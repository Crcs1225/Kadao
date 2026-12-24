import type { ReactNode } from "react";

import { AdminPageHeader } from "./admin-page-header";
import { aboutSection, type AdminSection } from "./admin-nav";

export function AdminPanelPage({ section, action, children }: { section: AdminSection; action?: ReactNode; children: ReactNode }) {
  return (
    <>
      <AdminPageHeader title={section} about={aboutSection(section)}>
        {action}
      </AdminPageHeader>
      <div className="min-w-0 flex-1 bg-slate-50 p-4 sm:p-8">{children}</div>
    </>
  );
}
