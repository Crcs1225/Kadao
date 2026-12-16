/**
 * "Get verified" (G-06, decided 2026-12-14): what each partner needs before Kadao marks it Verified (blue badge). A required
 * paper past its expiry drops the partner back to Pending. Since 2026-12-17 the badge blocks nothing for stays,
 * restaurants and guides: they take bookings without it.
 */

import { dayText } from "./dayText";

export type RestaurantPaperKind = "business_permit" | "barangay_clearance";
export const RESTAURANT_PAPER_LABEL: Record<RestaurantPaperKind, string> = {
  business_permit: "Business permit",
  barangay_clearance: "Barangay business clearance",
};

/** A restaurant is Verified with a business permit or a barangay business clearance on file and not expired. */
export const restaurantPaperValid = (permit: { expiresOn: string } | null | undefined, today: string) =>
  !!permit && permit.expiresOn >= today;

/** `paper`: a paper Kadao checks. Verified (the badge) needs every paper; the rest is setup. */
export type ChecklistItem = { id: string; label: string; done: boolean; detail?: string; paper?: boolean };
export type Checklist = { items: ChecklistItem[]; verified: boolean };

export const MIN_MENU_ITEMS = 5;

const PAPERS = new Set(["permit", "certificate", "boat_paper", "id", "license", "orcr"]);
/** Verified follows the papers only (decided 2026-12-14): the badge is about papers on file. */
const list = (items: ChecklistItem[]): Checklist => {
  const marked = items.map((i) => (PAPERS.has(i.id) ? { ...i, paper: true } : i));
  return { items: marked, verified: marked.filter((i) => i.paper).every((i) => i.done) };
};
const until = (expiresOn: string | null | undefined, today: string) =>
  !expiresOn ? undefined : expiresOn >= today ? `Valid until ${dayText(expiresOn, true)}` : `Expired on ${dayText(expiresOn, true)}`;

export function resortChecklist(r: { permitExpiresOn: string | null; permitOnFile: boolean; payoutAccount: boolean; ratedRooms: number }, today: string): Checklist {
  return list([
    { id: "permit", label: "Business permit (with expiry)", done: r.permitOnFile && !!r.permitExpiresOn && r.permitExpiresOn >= today, detail: until(r.permitExpiresOn, today) },
    { id: "payout", label: "Payout account", done: r.payoutAccount },
    { id: "room", label: "At least 1 room with a rate", done: r.ratedRooms >= 1 },
  ]);
}

export function restaurantChecklist(r: { permit: { kind: RestaurantPaperKind; expiresOn: string } | null; payoutAccount: boolean; menuItems: number }, today: string): Checklist {
  return list([
    {
      id: "permit", label: "Business permit or barangay business clearance (with expiry)", done: restaurantPaperValid(r.permit, today),
      detail: r.permit ? `${RESTAURANT_PAPER_LABEL[r.permit.kind]}: ${until(r.permit.expiresOn, today)}` : undefined,
    },
    { id: "payout", label: "Payout account", done: r.payoutAccount },
    { id: "menu", label: `At least ${MIN_MENU_ITEMS} menu items`, done: r.menuItems >= MIN_MENU_ITEMS, detail: `${r.menuItems} on the menu` },
  ]);
}

export function guideChecklist(g: { certificate: { number: string; expiresOn: string } | null; hourlyRate: number }, today: string): Checklist {
  return list([
    { id: "certificate", label: "LGU tour guide certificate (number and expiry)", done: !!g.certificate?.number && g.certificate.expiresOn >= today, detail: until(g.certificate?.expiresOn, today) },
    { id: "rates", label: "Your rates", done: g.hourlyRate > 0 },
  ]);
}

/** Drivers: license and OR/CR. Boats: a boat paper (MARINA certificate, PCG safety inspection or LGU registration) and an ID. */
export function driverChecklist(d: { boat: boolean; licenseExpiresOn: string | null; registrationExpiresOn: string | null; plate: string; seats: number | null }, today: string): Checklist {
  const valid = (on: string | null) => !!on && on >= today;
  return list(d.boat
    ? [
        { id: "boat_paper", label: "Boat paper: MARINA certificate, PCG safety inspection or LGU boat registration", done: valid(d.registrationExpiresOn), detail: until(d.registrationExpiresOn, today) },
        { id: "id", label: "Valid ID", done: valid(d.licenseExpiresOn), detail: until(d.licenseExpiresOn, today) },
        { id: "seats", label: "Boat name or number, and seats", done: !!d.plate.trim() && (d.seats ?? 0) > 0 },
      ]
    : [
        { id: "license", label: "Driver's license (with expiry)", done: valid(d.licenseExpiresOn), detail: until(d.licenseExpiresOn, today) },
        { id: "orcr", label: "OR/CR (with expiry)", done: valid(d.registrationExpiresOn), detail: until(d.registrationExpiresOn, today) },
        { id: "seats", label: "Plate number and seats", done: !!d.plate.trim() && (d.seats ?? 0) > 0 },
      ]);
}
