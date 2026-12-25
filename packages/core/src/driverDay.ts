import { charterExtrasAmount } from "./charter";
import { dayText } from "./dayText";
import { PAPER_LABEL, type PapersStatus } from "./driverPapers";
import { formatPesoExact, type Centavos } from "./money";

/**
 * What a driver is told and offered during their day, the same on the website and in the phone app (ADR 0010):
 * the papers message, and asking the passenger for extra time. The apps only draw it. Every text goes through
 * `t`, so the phone passes its translation; the English text is the key.
 */
export type Translate = (text: string, vars?: Record<string, string | number>) => string;

export const inEnglish: Translate = (text, vars) => text.replace(/\{(\w+)\}/g, (m, k: string) => (vars && k in vars ? String(vars[k]) : m));

/** R-07: what to tell the driver about their license and OR/CR, or null when nothing is due soon. */
export function papersNotice({ state, first }: PapersStatus, t: Translate = inEnglish): { urgent: boolean; text: string } | null {
  if (!first || (state !== "expired" && state !== "expiring")) return null;
  const paper = t(PAPER_LABEL[first.paper]);
  const date = dayText(first.expiresOn, true);
  if (state === "expired") return { urgent: true, text: t("Your {paper} expired on {date}. You won't get offers until you show the renewed {paper} to Kadao.", { paper, date }) };
  const when = first.daysLeft === 0 ? t("today") : first.daysLeft === 1 ? t("tomorrow") : t("in {days} days", { days: first.daysLeft });
  return { urgent: false, text: t("Your {paper} expires {when} ({date}). Renew it and show it to Kadao to keep getting offers.", { paper, when, date }) };
}

type Answer = "proposed" | "confirmed" | "declined";

/** Where asking the passenger for more cash stands. Until it is `confirmed`, the driver may ask, also again with another amount. */
export type AskStep =
  | { confirmed: string }
  | { confirmed: null; waiting: { title: string; note: string } | null; declined: string | null; ask: string };

/** D-07: time past the cutoff of a day ride. */
export const OVERTIME_CHOICES = [30, 60, 90, 120] as const;

export function overtimeStep(overtime: { minutesPastCutoff: number; amount: Centavos; status: Answer } | null, cutoff: string, t: Translate = inEnglish): AskStep {
  const amount = formatPesoExact(overtime?.amount ?? 0);
  if (overtime?.status === "confirmed") return { confirmed: t("Overtime confirmed: {minutes} min · {amount} cash", { minutes: overtime.minutesPastCutoff, amount }) };
  const waiting = overtime?.status === "proposed";
  return {
    confirmed: null,
    waiting: waiting ? { title: t("Waiting for the tourist to confirm {amount}", { amount }), note: t("Do not add the time until they confirm in their app.") } : null,
    declined: overtime?.status === "declined" ? t("The tourist declined the extra time. Finish by {cutoff}.", { cutoff }) : null,
    ask: waiting ? t("Change the request") : t("Add time / one more stop"),
  };
}

/** R-18: waiting past the free time (two-way), or overtime and extra km (half and whole day). */
export type ExtrasTrip = "two_way" | "half_day" | "whole_day";
export interface ExtrasRates { waitingFreeMinutes: number | null; waitingPerHour: Centavos | null; overtimePerHour: Centavos | null; extraKm: Centavos | null; includedKm: number | null }

export function extrasStep(extras: { amount: Centavos; status: Answer } | null, tripType: ExtrasTrip, t: Translate = inEnglish): AskStep {
  const amount = formatPesoExact(extras?.amount ?? 0);
  if (extras?.status === "confirmed") return { confirmed: t("Extras confirmed: {amount} cash", { amount }) };
  const waiting = extras?.status === "proposed";
  return {
    confirmed: null,
    waiting: waiting ? { title: t("Waiting for the passenger to confirm {amount}", { amount }), note: t("Collect it only after they confirm in their app.") } : null,
    declined: extras?.status === "declined" ? t("The passenger declined the extras. Collect nothing extra.") : null,
    ask: waiting ? t("Change the request") : tripType === "two_way" ? t("Ask for waiting time") : t("Ask for overtime or extra km"),
  };
}

/** The form for extras: its words and choices, from the rates saved with the booking. `km` is null on a two-way ride. */
export function extrasForm(tripType: ExtrasTrip, rates: ExtrasRates, t: Translate = inEnglish) {
  const twoWay = tripType === "two_way";
  const perHour = formatPesoExact((twoWay ? rates.waitingPerHour : rates.overtimePerHour) ?? 0);
  return {
    time: twoWay ? t("Waiting past the free {minutes} min", { minutes: rates.waitingFreeMinutes ?? 0 }) : t("Time past the package"),
    // Extras are charged per started hour, so whole hours are all the driver has to choose from.
    choices: (twoWay ? [60, 120, 180, 240] : [0, 60, 120, 180]).map((minutes) => ({ minutes, label: minutes === 0 ? t("None") : t("{hours} h", { hours: minutes / 60 }) })),
    timeRate: t("{amount} per started hour", { amount: perHour }),
    km: twoWay ? null : { label: t("Km past the included {km} km", { km: rates.includedKm ?? 0 }), rate: t("{amount} per started km", { amount: formatPesoExact(rates.extraKm ?? 0) }) },
  };
}

/** What to send for the driver's choice, and the cash it comes to; `amount` is null when there is nothing (valid) to ask for. */
export function extrasRequest(tripType: ExtrasTrip, rates: ExtrasRates, minutes: number, km: string) {
  const twoWay = tripType === "two_way";
  const ask = { waitingMinutes: twoWay ? minutes : 0, overtimeMinutes: twoWay ? 0 : minutes, extraKm: twoWay ? 0 : Number(km.trim().replace(",", ".") || 0) };
  try {
    return { ask, amount: charterExtrasAmount({ tripType, waitingPerHour: rates.waitingPerHour ?? 0, overtimePerHour: rates.overtimePerHour ?? 0, extraKm: rates.extraKm ?? 0 }, ask) };
  } catch {
    return { ask, amount: null };
  }
}
