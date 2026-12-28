import type { Metadata } from "next";

import { LandingPage } from "@/features/landing/landing-page";

export const metadata: Metadata = { alternates: { canonical: "/" },
  title: "Kadao: Bolinao rides, resorts, food and tour guides",
  description: "Plan your trip to Bolinao, Pangasinan with Kadao: book a private ride at a set price, and find resorts, restaurants and local tour guides.",
};

export default function Home() {
  return <LandingPage />;
}
