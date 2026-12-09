import { describe, expect, it } from "vitest";

import { daysUntil, isPapersDate, papersAllowOffers, papersStatus } from "./driverPapers";

const papers = { licenseExpiresOn: "2027-03-01", registrationExpiresOn: "2027-01-10" };

describe("driver papers", () => {
  it("count days to the first paper that expires", () => {
    expect(daysUntil("2027-01-10", "2026-12-10")).toBe(31);
    expect(papersStatus(papers, "2026-12-01")).toEqual({ state: "valid", first: { paper: "registration", expiresOn: "2027-01-10", daysLeft: 40 } });
    expect(papersStatus(papers, "2026-12-11").state).toBe("expiring");
  });

  it("are valid through the expiry date and expired the day after", () => {
    expect(papersStatus(papers, "2027-01-10")).toMatchObject({ state: "expiring", first: { daysLeft: 0 } });
    expect(papersAllowOffers(papers, "2027-01-10")).toBe(true);
    expect(papersStatus(papers, "2027-01-11").state).toBe("expired");
    expect(papersAllowOffers(papers, "2027-01-11")).toBe(false);
  });

  it("missing papers warn but do not stop offers", () => {
    expect(papersStatus(undefined, "2026-12-10")).toEqual({ state: "missing", first: null });
    expect(papersAllowOffers(undefined, "2026-12-10")).toBe(true);
  });

  it("accept only real calendar dates", () => {
    expect(isPapersDate("2027-02-28")).toBe(true);
    expect(isPapersDate("2027-02-30")).toBe(false);
    expect(isPapersDate("27-02-01")).toBe(false);
  });
});
