import { TouristUpdatesPage } from "@/features/tourist/tourist-updates-page";

export const instant = false;
export const metadata = { title: "Updates | Driver | Kadao" };

export default function DriverUpdatesPage() {
  return <TouristUpdatesPage bookingLinks={false} />;
}
