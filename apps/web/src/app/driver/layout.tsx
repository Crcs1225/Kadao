import { ConsoleSessionGate } from "@/features/auth/console-session-gate";
import type { Metadata } from "next";

import { DriverShell } from "@/features/driver/driver-shell";

export const metadata: Metadata = { robots: { index: false, follow: false }, title: "Kadao Driver" };
export const instant = false;

/** TODA driver area on the web: the queue, offers and trips, same rules as the app. */
export default function DriverLayout({ children }: { children: React.ReactNode }) {
  return <ConsoleSessionGate><DriverShell>{children}</DriverShell></ConsoleSessionGate>;
}
