import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import type { Metadata } from "next";

import { ResortsPage } from "@/features/site/resorts-page";

export const metadata: Metadata = { alternates: { canonical: "/resorts" },
  title: "Resorts · Kadao",
  description: "Resorts and places to stay in Bolinao, with a Verified badge on those whose business permit Kadao checked.",
};

export default function Page() {
  return <PublicCatalogGate service="stays"><ResortsPage /></PublicCatalogGate>;
}
