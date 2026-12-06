import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import type { Metadata } from "next";

import { ResortsPage } from "@/features/site/resorts-page";

export const metadata: Metadata = { alternates: { canonical: "/resorts" },
  title: "Resorts · Kadao",
  description: "Resorts in Bolinao with their permit status: verified, permit pending or unverified.",
};

export default function Page() {
  return <PublicCatalogGate service="stays"><ResortsPage /></PublicCatalogGate>;
}
