import { ConsoleSessionGate } from "@/features/auth/console-session-gate";
import type { Metadata } from "next";

import { GuideShell } from "@/features/guide/guide-shell";
import { AuthBoundary } from "@/features/auth/web-auth-provider";

export const metadata: Metadata = { robots: { index: false, follow: false }, title: "Kadao Guide" };
export const instant = false;

/** Local guide area on the web: certificate, availability, rates, requests and reviews. */
export default function GuideLayout({ children }: { children: React.ReactNode }) {
  return <AuthBoundary><ConsoleSessionGate><GuideShell>{children}</GuideShell></ConsoleSessionGate></AuthBoundary>;
}
