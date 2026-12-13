"use client";

import { useConvex, useMutation } from "convex/react";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useSubmit } from "@kadao/ui/use-submit";

import { useConfirm } from "@/components/ui/confirm-dialog";
import { errorText } from "@/lib/errors";
import { pesoExact } from "@/lib/format";

export function useGuestPickup(today: string) {
  const convex = useConvex();
  const confirm = useConfirm();
  const requestPickup = useMutation(api.resorts.requestPickup);
  const { busy, error, run } = useSubmit(errorText);

  function reviewPickup(resortBookingId: Id<"resortBookings">) {
    return run(resortBookingId, async () => {
      const expected = await convex.query(api.resorts.guestPickupQuote, { resortBookingId, today });
      if (await confirm({
        title: "Book this guest’s pickup?",
        body: `Kadao will bill your resort ${pesoExact(expected.total)} after the ride is completed and pay the driver. Your guest does not pay the driver.`,
        confirmLabel: "Book pickup",
      })) {
        await requestPickup({ resortBookingId, expected });
      }
    });
  }

  return { busy, error, reviewPickup };
}
