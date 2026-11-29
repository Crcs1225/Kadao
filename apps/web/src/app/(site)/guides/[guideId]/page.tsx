import type { Metadata } from "next";

import { GuideProfilePage } from "@/features/site/guide-profile-page";

export const metadata: Metadata = { title: "Local guide · Kadao", description: "An LGU-certified local guide in Bolinao: rates, reviews and open days." };

export default function Page() {
  return <GuideProfilePage />;
}
