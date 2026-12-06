import { ConsoleSessionGate } from "@/features/auth/console-session-gate";
import type { Metadata } from "next";

import { ConsoleShell } from "@/components/console/console-shell";
import { AuthBoundary } from "@/features/auth/web-auth-provider";

export const metadata: Metadata = { robots: { index: false, follow: false } };
// Protected console content waits for the client session to be verified.
export const instant = false;

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return <AuthBoundary><ConsoleSessionGate><ConsoleShell>{children}</ConsoleShell></ConsoleSessionGate></AuthBoundary>;
}
