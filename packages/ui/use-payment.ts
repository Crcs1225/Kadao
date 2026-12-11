import { useCallback } from "react";

import { useSubmit } from "./use-submit";

/** What the customer reads when the payment provider declined (nothing was charged). */
export const PAYMENT_FAILED = "Payment did not go through. You were not charged. Try again or use another method.";

class PaymentDeclined extends Error {}

/**
 * The pay button of every checkout, on the website and in the phone app (decided 2026-12-11): one payment at a time,
 * a declined payment reads `failed` (the phone passes its translation), any other error is worded by `describe`
 * (`errorText` on the web, `errorMessage` on the phone), and `onPaid` runs once it went through.
 */
export function usePayment(describe: (error: unknown) => string, failed: string = PAYMENT_FAILED) {
  const words = useCallback((e: unknown) => (e instanceof PaymentDeclined ? failed : describe(e)), [describe, failed]);
  const { pending, error, setError, run } = useSubmit(words);
  const pay = useCallback(
    (attempt: () => Promise<{ status: string }>, onPaid: () => void) =>
      run("pay", async () => {
        const result = await attempt();
        if (result.status === "failed") throw new PaymentDeclined();
        onPaid();
      }),
    [run],
  );
  return { paying: pending, error, setError, pay };
}
