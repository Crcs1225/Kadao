import type { Centavos } from "./money";

/** P2-01/P2-02: local tour guides. An LGU certificate is optional and counts toward Kadao Trusted; tourist screens never say "certified" (decided 2026-12-17). */

export type GuideStatus = "pending" | "approved" | "suspended" | "rejected";

export interface GuideCertificate {
  /** LGU / tourism office certificate number. */
  number: string;
  /** Tenant-local date "YYYY-MM-DD" after which the certificate is no longer valid. */
  expiresOn: string;
}

/** The guide's own prices. The guide is paid in cash at the tour, like a TODA fare. */
export interface GuideRates {
  /** Guiding, per hour. */
  hourly: Centavos;
  /** Photographer-assistant on top of hourly guiding (a separate line), or null if not offered. */
  photoAddOn: Centavos | null;
  /** Full day with photos included (one bundled line), or null if not offered. */
  fullDayPackage: Centavos | null;
}

export const GUIDE_MIN_HOURS = 1;
export const GUIDE_MAX_HOURS = 10;
export const GUIDE_MAX_GROUP = 20;
/** Highest price a guide may set for any rate (sanity bound, ₱20,000). */
export const GUIDE_MAX_RATE: Centavos = 2_000_000;

/** A certificate is valid through its expiry date (inclusive). */
export const certificateValid = (cert: GuideCertificate | null, onDate: string) => cert !== null && cert.expiresOn >= onDate;

/** TC-P2-01-01: only guides Kadao approved are shown to tourists or can be booked. */
export const guideListable = (guide: { status: GuideStatus }) => guide.status === "approved";

/** TC-P2-01-02: a certificate that Kadao checked and that has not expired. */
export const guideCertified = (guide: { status: GuideStatus; certificate: GuideCertificate | null; certificateUnchecked?: boolean }, onDate: string) =>
  guideListable(guide) && !guide.certificateUnchecked && certificateValid(guide.certificate, onDate);

export type GuideRequest = { kind: "hourly"; hours: number; photoAddOn: boolean } | { kind: "fullDay" };

export interface GuideQuoteLine {
  label: string;
  amount: Centavos;
}

export class GuideOptionUnavailableError extends Error {
  constructor(public readonly option: "photoAddOn" | "fullDayPackage") {
    super(`guide_option_unavailable:${option}`);
  }
}

/**
 * TC-P2-02-02: a bundled price is one line; hourly guiding with the photographer add-on is two.
 * Amounts come from the guide's rates; the client only says what it wants.
 */
export function quoteGuide(rates: GuideRates, request: GuideRequest): { lines: GuideQuoteLine[]; total: Centavos } {
  let lines: GuideQuoteLine[];
  if (request.kind === "fullDay") {
    if (rates.fullDayPackage === null) throw new GuideOptionUnavailableError("fullDayPackage");
    lines = [{ label: "Full-day package (photos included)", amount: rates.fullDayPackage }];
  } else {
    if (!Number.isInteger(request.hours) || request.hours < GUIDE_MIN_HOURS || request.hours > GUIDE_MAX_HOURS) throw new RangeError("invalid_hours");
    lines = [{ label: `Guiding · ${request.hours} h`, amount: rates.hourly * request.hours }];
    if (request.photoAddOn) {
      if (rates.photoAddOn === null) throw new GuideOptionUnavailableError("photoAddOn");
      lines.push({ label: "Photographer-assistant", amount: rates.photoAddOn });
    }
  }
  return { lines, total: lines.reduce((s, l) => s + l.amount, 0) };
}

/** Rates must be whole centavos, positive, and below the sanity bound. */
export function validRates(rates: GuideRates) {
  const ok = (n: number | null, required: boolean) => (n === null ? !required : Number.isInteger(n) && n > 0 && n <= GUIDE_MAX_RATE);
  return ok(rates.hourly, true) && ok(rates.photoAddOn, false) && ok(rates.fullDayPackage, false);
}
