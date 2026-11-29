import type { Metadata } from "next";

import { ResortsPage } from "@/features/site/resorts-page";

export const metadata: Metadata = {
  title: "Resorts · Kadao",
  description: "Resorts in Bolinao with their permit status: verified, permit pending or unverified.",
};

export default function Page() {
  return <ResortsPage />;
}
