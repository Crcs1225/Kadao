/**
 * Driver papers (R-07, 2026-12-10): the driver's license and the vehicle's OR/CR each have an expiry
 * date the admin records after checking them. Papers are valid through their expiry date. A driver
 * with expired papers gets no offers and cannot go online; reminders go out before that.
 */

export interface DriverPapers {
  licenseExpiresOn: string;
  registrationExpiresOn: string;
}

export type PapersState = "missing" | "valid" | "expiring" | "expired";

/** Days before expiry when the driver and the admins are reminded. */
export const PAPERS_REMINDER_DAYS = [30, 7, 1] as const;
/** From this many days left, the papers show as expiring. */
export const PAPERS_EXPIRING_DAYS = 30;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export const isPapersDate = (d: string) => DATE.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);

/** Whole days from `today` to `date` (both YYYY-MM-DD); negative once past. */
export const daysUntil = (date: string, today: string) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);

export interface PapersStatus {
  state: PapersState;
  /** The paper that expires first, and when. */
  first: { paper: "license" | "registration"; expiresOn: string; daysLeft: number } | null;
}

export function papersStatus(papers: DriverPapers | undefined | null, today: string): PapersStatus {
  if (!papers) return { state: "missing", first: null };
  const license = { paper: "license" as const, expiresOn: papers.licenseExpiresOn, daysLeft: daysUntil(papers.licenseExpiresOn, today) };
  const registration = { paper: "registration" as const, expiresOn: papers.registrationExpiresOn, daysLeft: daysUntil(papers.registrationExpiresOn, today) };
  const first = license.daysLeft <= registration.daysLeft ? license : registration;
  const state = first.daysLeft < 0 ? "expired" : first.daysLeft <= PAPERS_EXPIRING_DAYS ? "expiring" : "valid";
  return { state, first };
}

/** Expired papers stop offers. Missing papers (drivers from before 2026-12-10) only show a warning. */
export const papersAllowOffers = (papers: DriverPapers | undefined | null, today: string) => papersStatus(papers, today).state !== "expired";

export const PAPER_LABEL = { license: "driver's license", registration: "vehicle OR/CR" } as const;
