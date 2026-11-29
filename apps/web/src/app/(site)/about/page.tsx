import type { Metadata } from "next";

import { AboutPage } from "@/features/site/about-page";

export const metadata: Metadata = {
  title: "About Kadao · Kadao",
  description: "Kadao is a local travel app for Bolinao, Pangasinan, built for its TODA drivers, resorts and visitors.",
};

export default function Page() {
  return <AboutPage />;
}
