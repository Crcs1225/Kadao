import { DashboardPage } from "@/features/tourist/dashboard-page";

// The dashboard waits for the signed-in tourist's session and live data.
export const instant = false;

export default function Page() {
  return <DashboardPage />;
}
