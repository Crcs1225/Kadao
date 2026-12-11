/**
 * Partner reliability (decided 2026-12-11): a resort, restaurant or guide who cancels an accepted booking, or leaves a
 * request unanswered, gets a strike. At the town's `partners.alertStrikes` strikes within `partners.alertDays`, the
 * admins are alerted to review the partner. Drivers have their own thresholds (queue.driverAlert*), checked by the
 * same backend module (lib/reliability.ts).
 */
export type PartnerStrikeType = "cancelled" | "no_answer" | "not_fulfilled";
export const partnerNeedsReview = (strikes: number, alertStrikes: number) => strikes >= alertStrikes;
