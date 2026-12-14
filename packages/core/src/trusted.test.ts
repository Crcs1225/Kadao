import { describe, expect, it } from "vitest";

import { isTrusted, trustedUntil } from "./trusted";

describe("Kadao Trusted (G-08)", () => {
  const today = "2026-12-14";
  it("needs 2 different valid papers of the partner's kind", () => {
    expect(trustedUntil("restaurant", [{ paper: "sanitary_permit", expiresOn: "2027-06-30" }], today)).toBeNull();
    expect(trustedUntil("restaurant", [{ paper: "sanitary_permit", expiresOn: "2027-06-30" }, { paper: "sanitary_permit", expiresOn: "2027-12-31" }], today)).toBeNull();
    expect(trustedUntil("restaurant", [{ paper: "sanitary_permit", expiresOn: "2027-06-30" }, { paper: "dot_accreditation", expiresOn: "2027-12-31" }], today)).toBeNull();
    expect(trustedUntil("restaurant", [{ paper: "sanitary_permit", expiresOn: "2027-06-30" }, { paper: "bir_2303", expiresOn: "2028-12-31" }], today)).toBe("2027-06-30");
  });

  it("ignores expired papers and keeps the second-latest end with three", () => {
    const papers = [
      { paper: "dti_sec", expiresOn: "2026-12-01" },
      { paper: "fire_safety", expiresOn: "2027-03-01" },
      { paper: "sanitary_permit", expiresOn: "2027-09-01" },
      { paper: "bir_2303", expiresOn: "2028-01-01" },
    ];
    expect(trustedUntil("resort", papers, today)).toBe("2027-09-01");
  });

  it("falls back to Verified when below 2, and is never Trusted without Verified", () => {
    expect(isTrusted(true, "2027-01-01", today)).toBe(true);
    expect(isTrusted(true, "2026-12-13", today)).toBe(false);
    expect(isTrusted(false, "2027-01-01", today)).toBe(false);
    expect(isTrusted(true, null, today)).toBe(false);
  });
});
