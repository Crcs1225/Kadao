import type { Metadata } from "next";

import { CookiesPage } from "@/features/site/legal-pages";

export const metadata: Metadata = { alternates: { canonical: "/cookies" }, title: "Cookies and storage · Kadao", description: "The cookies and browser storage Kadao uses." };

export default function Page() {
  return <CookiesPage />;
}
