import { DAY_MS, manilaDate } from "./manila";
import { parsePesos } from "./money";
import { PAPER_MAX_YEARS } from "./resort";
import type { Role } from "./roles";

/**
 * Applying to work with Kadao (owner, 2026-12-10): one form per kind of partner, shown as it is by the phone
 * app and the website and checked again by the server. A new kind is one entry here, plus what approving it
 * creates (partners.ts in the backend).
 */
export const PARTNER_KINDS = ["driver", "guide", "resort", "restaurant"] as const satisfies readonly Role[];
export type PartnerKind = (typeof PARTNER_KINDS)[number];

export interface PartnerField {
  key: string;
  label: string;
  /** `date`: YYYY-MM-DD, today or later. `pesos`: an amount such as 350 or 350.50. */
  type: "text" | "long" | "date" | "number" | "pesos" | "choice";
  hint?: string;
  optional?: boolean;
  min?: number;
  max?: number;
  pattern?: RegExp;
  /** A `date` can be at most this many years ahead (a typo like 2207 is refused). */
  maxYears?: number;
  choices?: readonly { value: string; label: string }[];
}
export interface PartnerForm {
  title: string;
  intro: string;
  /** What to have at hand before starting. */
  need: string;
  fields: readonly PartnerField[];
  /** Photos (or a PDF) of papers. Only Kadao's admins see them. */
  files: readonly { key: string; label: string; optional?: boolean }[];
  terms: string;
  /** Passengers and guests must recognise the person: a profile photo comes first. */
  needsPhoto?: boolean;
}

const permit = [{ key: "permit", label: "Business permit (mayor's permit)", optional: true }] as const;
const BUSINESS_TERMS = "I own or run this business and may list it. What I wrote is true, I keep the permits my business needs, and I honor the bookings I confirm.";

export const PARTNER_FORMS: Record<PartnerKind, PartnerForm> = {
  driver: {
    title: "Driver",
    intro: "Drive tourists around Bolinao with your own tricycle. Kadao pays you every week.",
    need: "Your driver's license and the OR/CR of your tricycle.",
    needsPhoto: true,
    fields: [
      { key: "licenseNo", label: "Driver's license number", type: "text", hint: "e.g. N01-23-456789", min: 5, max: 20, pattern: /^[A-Za-z0-9-]+$/ },
      { key: "licenseExpiresOn", label: "License valid until", type: "date" },
      { key: "registrationNo", label: "OR/CR number", type: "text", min: 4, max: 30, pattern: /^[A-Za-z0-9 -]+$/ },
      { key: "registrationExpiresOn", label: "Registration valid until", type: "date" },
      { key: "plate", label: "Plate number", type: "text", min: 2, max: 20 },
      { key: "seats", label: "Passenger seats", type: "number", min: 1, max: 20 },
    ],
    files: [{ key: "license", label: "Driver's license" }, { key: "registration", label: "OR/CR" }],
    terms: "Every ride is private, so I take no other passengers on a booked ride. I charge only the price in the app, and extras only when the passenger agrees in the app. Breaking these terms can end my contract.",
  },
  guide: {
    title: "Tour guide",
    intro: "Show visitors your town. You set your rates and your days, and are paid in cash on the day.",
    need: "A clear photo of yourself. If you have an LGU tour guide certificate, add it too.",
    needsPhoto: true,
    fields: [
      { key: "bio", label: "About you", type: "long", hint: "What you know best and how you guide", min: 10, max: 500 },
      { key: "specialties", label: "Specialties", type: "text", hint: "Up to 5, with commas: caves, history, photos", optional: true, max: 200 },
      { key: "hourlyRate", label: "Your rate per hour (₱)", type: "pesos", min: 5_000, max: 1_000_000 },
      { key: "certificateNo", label: "Certificate number", type: "text", optional: true, min: 3, max: 40 },
      { key: "certificateExpiresOn", label: "Certificate valid until", type: "date", optional: true },
    ],
    files: [{ key: "certificate", label: "Tour guide certificate", optional: true }],
    terms: "What I wrote is true. I guide on the days I accept, and charge only the price agreed in the app.",
  },
  resort: {
    title: "Resort or place to stay",
    intro: "Take bookings and deposits online for your resort, hotel or transient house.",
    need: "A business permit gets you the Verified badge, and you can add it later. Rooms, rates and photos are added on the website after approval.",
    fields: [
      { key: "name", label: "Name of the place", type: "text", min: 2, max: 80 },
      { key: "stayType", label: "Kind of place", type: "choice", choices: [{ value: "resort", label: "Resort" }, { value: "hotel", label: "Hotel" }, { value: "transient", label: "Transient house" }] },
      { key: "address", label: "Address", type: "text", hint: "Street and barangay", min: 4, max: 160 },
      { key: "description", label: "About the place", type: "long", min: 10, max: 600 },
      { key: "permitExpiresOn", label: "Permit valid until", type: "date", hint: "With your permit you get the Verified badge", optional: true, maxYears: PAPER_MAX_YEARS.permit },
    ],
    files: permit,
    terms: BUSINESS_TERMS,
  },
  restaurant: {
    title: "Restaurant",
    intro: "Take food orders ahead for dine-in, pickup or delivery, and host events.",
    need: "A business permit gets you the Verified badge, and you can add it later. The menu and photos are added on the website after approval.",
    fields: [
      { key: "name", label: "Name of the restaurant", type: "text", min: 2, max: 80 },
      { key: "cuisine", label: "Kind of food", type: "text", hint: "e.g. Filipino seafood", min: 2, max: 60 },
      { key: "address", label: "Address", type: "text", hint: "Street and barangay", min: 4, max: 160 },
      { key: "openingHours", label: "Opening hours", type: "text", hint: "e.g. 9:00 AM - 9:00 PM daily", min: 3, max: 120 },
      { key: "description", label: "About the restaurant", type: "long", optional: true, max: 600 },
      { key: "permitExpiresOn", label: "Permit valid until", type: "date", hint: "With your permit you get the Verified badge", optional: true, maxYears: PAPER_MAX_YEARS.permit },
    ],
    files: permit,
    terms: BUSINESS_TERMS,
  },
};

/** The last day a paper may still run to, from today (YYYY-MM-DD). */
export const latestPaperExpiry = (today: string, years: number) => manilaDate(Date.parse(`${today}T00:00:00+08:00`) + years * 366 * DAY_MS);

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

function problem(f: PartnerField, value: string, today: string): string | null {
  if (!value) return f.optional ? null : `${f.label}: fill this in.`;
  switch (f.type) {
    case "date": return !isDate(value) ? `${f.label}: choose a date.` : value < today ? `${f.label}: it has expired. Renew it first.`
      : f.maxYears && value > latestPaperExpiry(today, f.maxYears) ? `${f.label}: at most ${f.maxYears} years from now. Check the year.` : null;
    case "choice": return f.choices!.some((c) => c.value === value) ? null : `${f.label}: choose one.`;
    case "number": return /^\d+$/.test(value) && Number(value) >= f.min! && Number(value) <= f.max! ? null : `${f.label}: from ${f.min} to ${f.max}.`;
    case "pesos": {
      const amount = parsePesos(value, { allowZero: false });
      return amount !== null && amount >= f.min! && amount <= f.max! ? null : `${f.label}: from ₱${f.min! / 100} to ₱${f.max! / 100}.`;
    }
    default:
      if (value.length < (f.min ?? 0)) return `${f.label}: at least ${f.min} characters.`;
      if (value.length > f.max!) return `${f.label}: at most ${f.max} characters.`;
      return f.pattern && !f.pattern.test(value) ? `${f.label}: letters, numbers and dashes only.` : null;
  }
}

/** The trimmed answers (only the form's own fields), and what is wrong per field. The apps and the server both use it. */
export function checkPartnerForm(kind: PartnerKind, values: Record<string, string>, today: string) {
  const clean: Record<string, string> = {};
  const problems: Record<string, string> = {};
  for (const f of PARTNER_FORMS[kind].fields) {
    const value = (values[f.key] ?? "").trim();
    if (value) clean[f.key] = value;
    const wrong = problem(f, value, today);
    if (wrong) problems[f.key] = wrong;
  }
  return { values: clean, problems, ok: Object.keys(problems).length === 0 };
}

/** "caves, history" as a list: at most 5, 40 characters each. */
export const partnerSpecialties = (text: string | undefined) => (text ?? "").split(",").map((s) => s.trim().slice(0, 40)).filter(Boolean).slice(0, 5);
