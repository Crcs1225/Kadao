import type { Metadata } from "next";

import { PartnersSitePage } from "@/features/partners/partners-site-page";

export const metadata: Metadata = { alternates: { canonical: "/partners" },
  title: "Become a partner · Kadao",
  description: "Drivers, tour guides, resorts and restaurants in Bolinao: apply online to work with Kadao.",
};

export default function Page() {
  return <PartnersSitePage />;
}
