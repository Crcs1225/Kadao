import { DAY_MS } from "./manila";

/** A guide or a place answers a request within this time, or it closes by itself and the customer can look elsewhere. */
export const ANSWER_WITHIN_MS = DAY_MS;

/** The latest moment a request can be answered: a day after it was sent, and never after the booking would start. */
export const answerBy = (askedAt: number, startsAt: number): number => Math.min(askedAt + ANSWER_WITHIN_MS, startsAt);

/** Why a request or booking ended without the customer asking for it. */
export type Closed = { by: "partner" | "no_answer" | "no_payment"; reason?: string };

/** What the customer reads about it. `partner` is the name of the guide or place. */
export function closedNote(closed: Closed, partner: string): string {
  if (closed.by === "no_payment") return "Kadao's fee was not paid in time, so this booking was cancelled.";
  if (closed.by === "no_answer") return `${partner} did not answer in time, so this request was closed. You paid nothing for it.`;
  return `${partner} cancelled: ${closed.reason ?? "no reason given"}`;
}
