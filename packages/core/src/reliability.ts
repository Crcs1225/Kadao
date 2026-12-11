/**
 * Partner reliability (decided 2026-12-11): a resort, restaurant or guide who cancels an accepted booking, or leaves a
 * request unanswered, gets a strike. At `alertAt` strikes within `days`, the admins are alerted to review the partner.
 * Drivers have their own rule (driverCancelsNeedReview).
 */
export const PARTNER_STRIKES = { alertAt: 3, days: 30 } as const;
export type PartnerStrikeType = "cancelled" | "no_answer" | "not_fulfilled";
export const partnerNeedsReview = (strikes: number) => strikes >= PARTNER_STRIKES.alertAt;
