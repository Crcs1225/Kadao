import { ConsoleSessionGate } from "@/features/auth/console-session-gate";
import type { Metadata } from "next";

import { ConsoleShell } from "@/components/console/console-shell";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return <ConsoleSessionGate><ConsoleShell>{children}</ConsoleShell></ConsoleSessionGate>;
}
