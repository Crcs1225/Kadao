import type { Metadata } from "next";

import { LandingPage } from "@/features/landing/landing-page";

export const metadata: Metadata = { alternates: { canonical: "/" },
  title: "Kadao · Explore Bolinao your way",
  description: "Book a private tricycle in Bolinao at Kadao's set price, one-way, two-way or by the day, and find resorts with their permit status shown.",
};

export default function Home() {
  return <LandingPage />;
}
