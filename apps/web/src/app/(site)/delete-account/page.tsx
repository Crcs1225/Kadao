import type { Metadata } from "next";

import { DeleteAccountHelpPage } from "@/features/site/legal-pages";

export const metadata: Metadata = { alternates: { canonical: "/delete-account" }, title: "Delete your account · Kadao", description: "How to delete your Kadao account and data, in the app, on the website or by email." };

export default function Page() {
  return <DeleteAccountHelpPage />;
}
