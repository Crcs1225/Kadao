import type { Metadata } from "next";

import { GuideShell } from "@/features/guide/guide-shell";

export const metadata: Metadata = { robots: { index: false, follow: false }, title: "Kadao Guide" };

/** Local guide area on the web: certificate, availability, rates, requests and reviews. */
export default function GuideLayout({ children }: { children: React.ReactNode }) {
  return <GuideShell>{children}</GuideShell>;
}
