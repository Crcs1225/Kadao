"use client";

import { DetailUnavailable } from "@/components/ui/detail-unavailable";

export function BookingUnavailable() {
  return <DetailUnavailable title="Booking unavailable" description="Check the link or open a booking from your list." href="/dashboard/bookings" linkLabel="Go to my bookings" />;
}
