import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { AdminPageHeader } from "./admin-page-header";
import type { AdminSection } from "./admin-shell";

export function AdminPanelPage({ section, children }: { section: AdminSection; children: ReactNode }) {
  return (
    <>
      <AdminPageHeader title={section}>
        <Link href="/admin" className="inline-flex min-h-10 items-center gap-2 rounded-full bg-primary-soft px-4 text-sm font-bold text-ink hover:bg-primary/20">
          <ArrowLeft size={16} aria-hidden="true" />
          Dashboard
        </Link>
      </AdminPageHeader>
      <div className="flex-1 bg-cream p-4 sm:p-8">{children}</div>
    </>
  );
}
