import { TouristUpdatesPage } from "@/features/tourist/tourist-updates-page";

export const metadata = { title: "Updates | Resort | Kadao" };

/** The resort owner's notifications (new requests, answers, cancellations). */
export default function Page() {
  return <TouristUpdatesPage bookingLinks={false} />;
}
