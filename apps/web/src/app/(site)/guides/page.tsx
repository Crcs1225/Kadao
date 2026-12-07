import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import type { Metadata } from "next";

import { GuidesPage } from "@/features/site/guides-page";

export const metadata: Metadata = { alternates: { canonical: "/guides" },
  title: "Guides · Kadao",
  description: "Book an LGU-certified local guide in Bolinao, and read how to get around by private tricycle and stay safe.",
};

export default function Page() {
  return <PublicCatalogGate service="guides"><GuidesPage /></PublicCatalogGate>;
}
