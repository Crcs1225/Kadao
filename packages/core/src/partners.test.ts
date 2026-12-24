import { describe, expect, it } from "vitest";

import { checkPartnerForm } from "./partners";

describe("the permit date in an application", () => {
  const today = "2026-12-25";
  const permit = (permitExpiresOn: string) => checkPartnerForm("resort", { permitExpiresOn }, today).problems.permitExpiresOn;

  it("is today or later, and at most 3 years ahead", () => {
    expect(permit("2027-12-31")).toBeUndefined();
    expect(permit("2026-12-24")).toContain("expired");
    expect(permit("2207-12-31")).toContain("at most 3 years from now");
  });
});
