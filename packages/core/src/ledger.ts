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

/** Validates and appends. */
export function append(entries: readonly LedgerEntry[], entry: LedgerEntry): LedgerEntry[] {
  assertCanAppend(entries, entry);
  return [...entries, entry];
}
