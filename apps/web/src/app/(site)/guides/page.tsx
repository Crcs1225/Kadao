import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import type { Metadata } from "next";

import { GuidesPage } from "@/features/site/guides-page";

export const metadata: Metadata = { alternates: { canonical: "/guides" },
  title: "Bolinao tour guides and how to get around · Kadao",
  description: "Book a local tour guide in Bolinao, Pangasinan, and read how to get around by private tricycle and stay safe.",
};

export default function Page() {
  return <PublicCatalogGate service="guides"><GuidesPage /></PublicCatalogGate>;
}
