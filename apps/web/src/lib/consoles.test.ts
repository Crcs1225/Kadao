import { describe, expect, it } from "vitest";

import { landingPath, touristReturnPath } from "./consoles";

describe("where a tourist lands after signing in", () => {
  it("keeps the tourist page they opened", () => {
    for (const path of ["/dashboard/bookings", "/dashboard/account", "/dashboard/stays/requests", "/dashboard/restaurants/orders/abc123", "/dashboard/checkout/guide/abc123", "/guides/abc123"]) {
      expect(touristReturnPath(path)).toBe(path);
    }
  });
  it("keeps the route or place chosen on a public page", () => {
    expect(touristReturnPath("/dashboard/book?trip=whole_day&route=abc123")).toBe("/dashboard/book?trip=whole_day&route=abc123");
  });
  it("brings every role back to Report a problem, and only tourists to tourist pages", () => {
    expect(landingPath("driver", "/report-bug")).toBe("/report-bug");
    expect(landingPath("tourist", "/dashboard/wallet")).toBe("/dashboard/wallet");
    expect(landingPath("driver", "/dashboard/wallet")).toBe("/driver");
    expect(landingPath("admin", "//evil.example")).toBe("/admin");
  });
  it("refuses other sites, other consoles and odd queries", () => {
    for (const path of [null, "//evil.example", "https://evil.example", "/admin", "/dashboard/book?x=//evil.example", "/dashboard/bookings/../../admin", "/dashboard/wallet/x"]) {
      expect(touristReturnPath(path)).toBeNull();
    }
  });
});
