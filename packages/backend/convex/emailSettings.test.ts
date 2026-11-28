import { describe, expect, it } from "vitest";

import { emailSettingsProblems } from "./lib/emailSettings";

const cloud = "https://happy-otter-123.convex.cloud";
const ready = { CONVEX_CLOUD_URL: cloud, SITE_URL: "https://kadao.ph", RESEND_API_KEY: "re_x", AUTH_EMAIL_FROM: "Kadao <hello@kadao.ph>" };

describe("email settings check (blocks a cloud deploy that would send broken links)", () => {
  it("local development needs nothing", () => {
    expect(emailSettingsProblems({ CONVEX_CLOUD_URL: "http://127.0.0.1:3210" })).toEqual([]);
    expect(emailSettingsProblems({ CONVEX_CLOUD_URL: "http://localhost:3210" })).toEqual([]);
  });
  it("a fully configured cloud deployment passes", () => {
    expect(emailSettingsProblems(ready)).toEqual([]);
  });
  it("a cloud deployment without settings lists all three", () => {
    expect(emailSettingsProblems({ CONVEX_CLOUD_URL: cloud })).toHaveLength(3);
  });
  it("rejects an http:// site, the localhost default and Resend's test sender", () => {
    expect(emailSettingsProblems({ ...ready, SITE_URL: "http://kadao.ph" })[0]).toMatch(/SITE_URL/);
    expect(emailSettingsProblems({ ...ready, AUTH_EMAIL_FROM: "Kadao <onboarding@resend.dev>" })[0]).toMatch(/AUTH_EMAIL_FROM/);
  });
  it("a look-alike host is not treated as local", () => {
    expect(emailSettingsProblems({ CONVEX_CLOUD_URL: "https://localhost.evil.example" })).toHaveLength(3);
  });
});
