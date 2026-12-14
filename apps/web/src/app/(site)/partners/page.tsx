import type { Metadata } from "next";

import { isLeadKind } from "@/features/partners/lead-kinds";
import { PartnersSitePage } from "@/features/partners/partners-site-page";

export const metadata: Metadata = { alternates: { canonical: "/partners" },
  title: "Become a partner · Kadao",
  description: "Drivers, tour guides, resorts and restaurants in Bolinao: apply online to work with Kadao.",
};

/** `?kind=rental` (from a coming-soon page) opens the request form with that kind chosen. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { kind } = await searchParams;
  return <PartnersSitePage kind={isLeadKind(kind) ? kind : undefined} />;
}
