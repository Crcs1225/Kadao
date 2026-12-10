import type { Centavos } from "./money";

/**
 * Append-only credit ledger. Credit is issued by the system, never bought:
 * no top-ups in the MVP. Only booking fees and deposits ever become credit.
 */
export type LedgerEntry =
  | { kind: "credit_cancellation"; amount: Centavos; bookingId: string; at: string }
  | { kind: "credit_promo"; amount: Centavos; issuedBy: string; at: string }
  | { kind: "debit_checkout"; amount: Centavos; bookingId: string; at: string }
  | { kind: "debit_cash_refund"; amount: Centavos; refundRequestId: string; paymentRef: string; at: string };

/** The two fields balance math needs; stored rows can carry more. */
export type LedgerAmount = Pick<LedgerEntry, "kind" | "amount">;

const isDebit = (e: LedgerAmount) => e.kind.startsWith("debit_");

export const balance = (entries: readonly LedgerAmount[]): Centavos =>
  entries.reduce((sum, e) => sum + (isDebit(e) ? -e.amount : e.amount), 0);

/** Throws on non-positive amounts or overdrafts. Use before writing a ledger row. */
export function assertCanAppend(entries: readonly LedgerAmount[], entry: LedgerAmount): void {
  if (!Number.isInteger(entry.amount) || entry.amount <= 0) throw new Error("Ledger amounts must be positive centavos");
  if (isDebit(entry) && entry.amount > balance(entries)) throw new Error("Insufficient credit");
}

/** A stored row: `ref` is the booking (or order) a checkout paid and a cancellation gives back. */
export type CreditRow = LedgerAmount & { ref: string };

/**
 * How much of an entry is promo credit (decided 2026-12-10: promo credit pays bookings and is never
 * cashed out). Checkouts use promo credit first. A cancellation gives back as promo what that booking
 * was paid with (`promoSpentOnRef`), so cancelling cannot turn it into cash. Cash-outs take other credit
 * first; only those asked for before the rule can reach promo credit.
 */
export function promoPart(before: { balance: Centavos; promo: Centavos }, entry: LedgerAmount, promoSpentOnRef: Centavos): Centavos {
  switch (entry.kind) {
    case "credit_promo": return entry.amount;
    case "debit_checkout": return Math.min(before.promo, entry.amount);
    case "credit_cancellation": return Math.min(Math.max(0, promoSpentOnRef), entry.amount);
    case "debit_cash_refund": return Math.min(before.promo, Math.max(0, entry.amount - (before.balance - before.promo)));
  }
}

/** Replays a whole history (oldest first): the promo credit left, and what is still spent per booking. */
export function replayPromo(entries: readonly CreditRow[]): { promo: Centavos; spentOn: Map<string, Centavos> } {
  const state = { balance: 0, promo: 0 };
  const spentOn = new Map<string, Centavos>();
  for (const e of entries) {
    const part = promoPart(state, e, spentOn.get(e.ref) ?? 0);
    const sign = isDebit(e) ? -1 : 1;
    if (e.kind === "debit_checkout" || e.kind === "credit_cancellation") spentOn.set(e.ref, (spentOn.get(e.ref) ?? 0) - sign * part);
    state.balance += sign * e.amount;
    state.promo += sign * part;
  }
  return { promo: state.promo, spentOn };
}

/** Validates and appends. */
export function append(entries: readonly LedgerEntry[], entry: LedgerEntry): LedgerEntry[] {
  assertCanAppend(entries, entry);
  return [...entries, entry];
}
