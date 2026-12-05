import type { Metadata } from "next";

import { PrivacyPage } from "@/features/site/legal-pages";

export const metadata: Metadata = { alternates: { canonical: "/privacy" }, title: "Privacy policy · Kadao", description: "What personal data Kadao collects, why, who sees it and your rights under RA 10173." };

export default function Page() {
  return <PrivacyPage />;
}
