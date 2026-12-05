import type { Metadata } from "next";

import { AboutPage } from "@/features/site/about-page";

export const metadata: Metadata = { alternates: { canonical: "/about" },
  title: "About Kadao · Kadao",
  description: "Kadao by KBITSolutions: the all-in-one local travel platform for bookings, transportation, food, stays and guides, started in Bolinao, Pangasinan.",
};

export default function Page() {
  return <AboutPage />;
}
