import type { Metadata } from "next";

import { ReportBugPage } from "@/features/bug-reports/report-bug-page";

export const metadata: Metadata = { robots: { index: false, follow: false }, title: "Report a problem · Kadao" };

/** Signed-in only (middleware.ts), for every role: it is not in the public page list. */
export default function Page() {
  return <ReportBugPage />;
}
