import type { ReactNode } from "react";

import { AdminShell } from "@/features/admin/admin-shell";

// The shared console gate can defer this nested layout until authentication finishes.
export const instant = false;

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
