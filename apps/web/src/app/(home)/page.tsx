import type { Metadata } from "next";

import { LandingPage } from "@/features/landing/landing-page";

export const metadata: Metadata = { alternates: { canonical: "/" },
  title: "Kadao · Explore Bolinao your way",
  description: "Book TODA tricycle rides and tours in Bolinao at the official fares, and find resorts with their permit status shown.",
};

export default function Home() {
  return <LandingPage />;
}
