import { describe, expect, it } from "vitest";

import { driverChecklist, restaurantChecklist, restaurantPaperValid } from "./verification";

const today = "2026-12-14";

describe("get verified (G-06)", () => {
  it("a restaurant with only a barangay clearance on file is Verified", () => {
    const c = restaurantChecklist({ permit: { kind: "barangay_clearance", expiresOn: "2027-06-30" }, payoutAccount: true, menuItems: 5 }, today);
    expect(c.verified).toBe(true);
  });
  it("an expired paper makes the partner Pending again", () => {
    expect(restaurantPaperValid({ expiresOn: "2026-12-13" }, today)).toBe(false);
    const c = restaurantChecklist({ permit: { kind: "business_permit", expiresOn: "2026-12-13" }, payoutAccount: true, menuItems: 9 }, today);
    expect(c.verified).toBe(false);
    expect(c.items[0]).toMatchObject({ done: false, detail: "Business permit: Expired on 2026-12-13" });
  });
  it("a boat needs a boat paper and an ID instead of a license and OR/CR", () => {
    const c = driverChecklist({ boat: true, licenseExpiresOn: "2027-01-01", registrationExpiresOn: "2027-01-01", plate: "Silaki 2", seats: 10 }, today);
    expect(c.verified).toBe(true);
    expect(c.items.map((i) => i.id)).toEqual(["boat_paper", "id", "seats"]);
  });
});
