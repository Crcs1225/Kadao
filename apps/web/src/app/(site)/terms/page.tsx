import type { Metadata } from "next";

import { TermsPage } from "@/features/site/legal-pages";

export const metadata: Metadata = { alternates: { canonical: "/terms" }, title: "Terms and conditions · Kadao", description: "How Kadao works for travellers, drivers, guides and businesses." };

export default function Page() {
  return <TermsPage />;
}
