import { describe, expect, it } from "vitest";

import { cleanContact, leadSource, NOT_A_SOURCE, SHARE_APPS, shareAppUrl, shareApps, shareLink } from "./listingLeads";

describe("listing leads", () => {
  it("keeps only safe contact links for each channel", () => {
    expect(cleanContact("facebook", "facebook.com/CasaBolinao")).toBe("https://facebook.com/CasaBolinao");
    expect(cleanContact("facebook", "https://m.me/CasaBolinao")).toBe("https://m.me/CasaBolinao");
    expect(cleanContact("facebook", "https://facebook.com/")).toBeNull();
    expect(cleanContact("facebook", "https://evil.example/facebook.com")).toBeNull();
    expect(cleanContact("facebook", "javascript:alert(1)")).toBeNull();
    expect(cleanContact("instagram", "http://instagram.com/casa")).toBe("https://instagram.com/casa");
    expect(cleanContact("instagram", "https://facebook.com/casa")).toBeNull();
    expect(cleanContact("website", "casabolinao.ph")).toBe("https://casabolinao.ph/");
    expect(cleanContact("website", "https://user:pw@casa.ph")).toBeNull();
    expect(cleanContact("website", "localhost")).toBeNull();
    expect(cleanContact("phone", "0917 123 4567")).toBe("09171234567");
    expect(cleanContact("phone", "+63 917 123 4567")).toBe("+639171234567");
    expect(cleanContact("phone", "12345")).toBeNull();
  });

  it("names where a visit came from: UTM tags, then the referring site, else direct", () => {
    expect(leadSource({ source: "Facebook", medium: "Social Post", campaign: "Dec Launch" }, "https://google.com/", "kadao.app"))
      .toEqual({ source: "facebook", medium: "social_post", campaign: "dec_launch" });
    expect(leadSource({}, "https://www.google.com/search?q=x", "kadao.app")).toEqual({ source: "google", medium: "organic", campaign: null });
    expect(leadSource({}, "https://l.facebook.com/l.php", "kadao.app")).toEqual({ source: "facebook", medium: "social", campaign: null });
    expect(leadSource({}, "https://casabolinao.ph/rooms", "kadao.app")).toEqual({ source: "casabolinao.ph", medium: "referral", campaign: null });
    expect(leadSource({}, "https://kadao.app/resorts", "kadao.app")).toEqual({ source: "direct", medium: "none", campaign: null });
    expect(leadSource({ source: "<script>" }, null, null)).toEqual({ source: "script", medium: "link", campaign: null });
  });

  it("never takes a sign-in or payment page as the source", () => {
    for (const host of ["accounts.google.com", "clerk.kadao.app", "happy-cat-12.clerk.accounts.dev", "pm.paymongo.com"]) expect(NOT_A_SOURCE.test(host), host).toBe(true);
    for (const host of ["google.com", "facebook.com", "casabolinao.ph"]) expect(NOT_A_SOURCE.test(host), host).toBe(false);
  });
});

describe("share apps", () => {
  const post = { url: "https://kadao.app/blog/food?a=1&b=2", title: "Food & fun" };
  it("fills in each app's share page with the whole address and title", () => {
    for (const app of SHARE_APPS) expect(shareAppUrl(app, post)).toContain("https%3A%2F%2Fkadao.app%2Fblog%2Ffood%3Fa%3D1%26b%3D2");
    expect(shareAppUrl("x", post)).toContain("text=Food%20%26%20fun&url=");
    expect(shareAppUrl("email", post)).toMatch(/^mailto:\?subject=Food%20%26%20fun&body=/);
  });
  it("offers Messenger and Viber on phones only, and Pinterest only with a picture", () => {
    expect(shareApps({ phone: false, image: false })).not.toContain("messenger");
    expect(shareApps({ phone: false, image: false })).not.toContain("viber");
    expect(shareApps({ phone: false, image: false })).not.toContain("pinterest");
    expect(shareApps({ phone: true, image: true })).toEqual([...SHARE_APPS]);
  });
});

describe("shared links (G-01)", () => {
  it("tags a signed-in customer's link with the share source, medium and their code", () => {
    const url = new URL(shareLink("https://kadao.app", "/resorts/abc", "share_sheet", "k7m2p9qa"));
    expect(url.pathname).toBe("/resorts/abc");
    expect(Object.fromEntries(url.searchParams)).toEqual({ utm_source: "tourist_share", utm_medium: "share_sheet", ref: "k7m2p9qa" });
  });
  it("leaves the code out for a guest", () => {
    const url = new URL(shareLink("https://kadao.app", "/guides/g1", "copy_link", null));
    expect(url.searchParams.get("ref")).toBeNull();
    expect(url.searchParams.get("utm_medium")).toBe("copy_link");
  });
});
