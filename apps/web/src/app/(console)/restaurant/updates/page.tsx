import { TouristUpdatesPage } from "@/features/tourist/tourist-updates-page";

export const metadata = { title: "Updates | Restaurant | Kadao" };

/** The restaurant owner's notifications (new requests, answers, cancellations). */
export default function Page() {
  return <TouristUpdatesPage bookingLinks={false} />;
}
