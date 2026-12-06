import type { Metadata } from "next";

import { TouristShell } from "@/features/tourist/tourist-shell";

export const metadata: Metadata = { robots: { index: false, follow: false }, title: "Your Kadao" };
export const instant = false;

/** Signed-in tourist area on the web: book, pay the fee, follow the trip. */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <TouristShell>{children}</TouristShell>;
}
