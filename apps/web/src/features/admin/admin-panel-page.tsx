import { ArrowLeft } from "lucide-react";
import { btn } from "@/components/ui/button-styles";
import { NavigationLink } from "@/components/ui/navigation-link";
import type { ReactNode } from "react";

import { AdminPageHeader } from "./admin-page-header";
import type { AdminSection } from "./admin-shell";

export function AdminPanelPage({ section, action, children }: { section: AdminSection; action?: ReactNode; children: ReactNode }) {
  return (
    <>
      <AdminPageHeader title={section}>
        <div className="flex flex-wrap items-center gap-2">
          {action}
          <NavigationLink href="/admin" className={`${btn.outline} inline-flex items-center gap-2`}>
            <ArrowLeft size={16} aria-hidden="true" />
            Dashboard
          </NavigationLink>
        </div>
      </AdminPageHeader>
      <div className="min-w-0 flex-1 bg-slate-50 p-4 sm:p-8">{children}</div>
    </>
  );
}
