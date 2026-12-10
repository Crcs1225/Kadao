import { TouristUpdatesPage } from "@/features/tourist/tourist-updates-page";

export const metadata = { title: "Updates | Guide | Kadao" };

export default function Page() {
  return <TouristUpdatesPage bookingLinks={false} />;
}
