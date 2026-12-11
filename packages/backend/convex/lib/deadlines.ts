import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { manualPaymentWaiting } from "./manualPayment";

/**
 * What every "time to pay ran out" job decides first (decided 2026-12-11): nothing to do without a deadline; wait while
 * the customer's QR payment is being checked (they paid in time); come back at the deadline if the job ran early.
 * True: the time ran out, so the job frees the booking now.
 */
export async function payDeadlinePassed(
  ctx: MutationCtx,
  bookingId: Id<"resortBookings"> | Id<"guideBookings">,
  payBy: number | null | undefined,
  again: (at: number) => Promise<unknown>,
): Promise<boolean> {
  if (payBy === null || payBy === undefined) return false;
  if (await manualPaymentWaiting(ctx, bookingId)) return false;
  if (Date.now() < payBy) {
    await again(payBy);
    return false;
  }
  return true;
}
