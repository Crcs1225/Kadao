import resendComponent from "@convex-dev/resend/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEMO_PASSWORD, seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";

/** Cloudflare Turnstile on the public forms and Kadao's own sign-ins (SEC-01, 2026-12-16). */

const lead = { tenantSlug: "bolinao", kind: "driver" as const, name: "Jun Reyes", phone: "0917 123 4567", message: "" };
const login = { username: "driver01", password: DEMO_PASSWORD };

/** What Cloudflare answers in this test; returns what it was asked. */
function cloudflare(answer: object | Error) {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => {
    if (answer instanceof Error) throw answer;
    return new Response(JSON.stringify(answer));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function backend() {
  const t = await seededBackend();
  // Makes the demo driver's login.
  vi.stubEnv("TURNSTILE_SECRET_KEY", undefined);
  await signInAs(t, "driver01");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
  return t;
}

beforeEach(() => {
  vi.stubEnv("TURNSTILE_SITE_KEY", "site");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("bot check", () => {
  it("is off, and asks nobody, until both keys are set", async () => {
    const t = await seededBackend();
    expect(await t.query(api.botCheck.config, {})).toEqual({ siteKey: "site" });
    vi.stubEnv("TURNSTILE_SECRET_KEY", undefined);
    const asked = cloudflare({ success: false });
    expect(await t.query(api.botCheck.config, {})).toEqual({ siteKey: null });
    expect(await t.action(api.botCheck.verify, { purpose: "request_access", who: lead.phone, token: "x" })).toBeNull();
    expect(asked).not.toHaveBeenCalled();
    expect(await t.mutation(api.partnerLeads.submit, lead)).toEqual({ ok: true, already: false });
  });

  it("refuses every guarded form and sign-in without a pass", async () => {
    const t = await backend();
    resendComponent.register(t);
    const listingId = await t.run(async (ctx) => await ctx.db.insert("resorts", {
      tenantId: (await ctx.db.query("tenants").first())!._id, ownerId: null, name: "Casa Free", description: "Beach huts", rating: 0, ratingCount: 0, permit: null,
    }));
    await expect(t.mutation(api.partnerLeads.submit, lead)).rejects.toThrow(/bot_check_required/);
    await expect(t.mutation(api.serviceWaitlist.join, { tenantSlug: "bolinao", service: "rentals", email: "ana@gmail.com", consent: true })).rejects.toThrow(/bot_check_required/);
    await expect(t.mutation(api.listingInquiries.submit, { tenantSlug: "bolinao", kind: "resort", listingId, name: "Ana", mobile: "09171234567", guests: 2, consent: true })).rejects.toThrow(/bot_check_required/);
    await expect(t.mutation(api.auth.signInWithUsernamePassword, login)).rejects.toThrow(/bot_check_required/);
    await expect(t.mutation(api.auth.signInWithEmailPassword, { email: "ana@gmail.com", password: "x" })).rejects.toThrow(/bot_check_required/);
    await expect(t.mutation(api.auth.signUpWithEmailPassword, { email: "ana@gmail.com", password: "Sunset-at-Patar-42" })).rejects.toThrow(/bot_check_required/);
    await expect(t.mutation(api.auth.startPasswordRecovery, { email: "ana@gmail.com" })).rejects.toThrow(/bot_check_required/);
  });

  it("gives one try per check, for the same person however the number is typed", async () => {
    const t = await backend();
    const asked = cloudflare({ success: true, action: "request_access" });
    await t.action(api.botCheck.verify, { purpose: "request_access", who: "+63 917 123 4567", token: "good" });
    expect(JSON.parse(String(asked.mock.calls[0]![1].body))).toEqual({ secret: "secret", response: "good" });
    // Nothing that says who it was is kept.
    const [pass] = await t.run((ctx) => ctx.db.query("botPasses").collect());
    expect(pass?.key).toMatch(/^[0-9a-f]{64}$/);
    await expect(t.mutation(api.partnerLeads.submit, { ...lead, phone: "09181234567" })).rejects.toThrow(/bot_check_required/);
    expect(await t.mutation(api.partnerLeads.submit, lead)).toEqual({ ok: true, already: false });
    await expect(t.mutation(api.partnerLeads.submit, lead)).rejects.toThrow(/bot_check_required/);
  });

  it("a wrong password uses up the pass, so every guess needs a new check", async () => {
    const t = await backend();
    cloudflare({ success: true });
    const check = () => t.action(api.botCheck.verify, { purpose: "sign_in", who: " Driver01 ", token: "good" });
    await check();
    expect(await t.mutation(api.auth.signInWithUsernamePassword, { ...login, password: "wrong-password-1" })).toMatchObject({ status: "error" });
    await expect(t.mutation(api.auth.signInWithUsernamePassword, login)).rejects.toThrow(/bot_check_required/);
    await check();
    expect(await t.mutation(api.auth.signInWithUsernamePassword, login)).toMatchObject({ status: "complete" });
  });

  it("refuses a bad answer, and an answer made on another form", async () => {
    const t = await backend();
    const check = { purpose: "sign_in" as const, who: "driver01", token: "x" };
    cloudflare({ success: false, "error-codes": ["invalid-input-response"] });
    await expect(t.action(api.botCheck.verify, check)).rejects.toThrow(/bot_check_failed/);
    cloudflare({ success: true, action: "notify" });
    await expect(t.action(api.botCheck.verify, check)).rejects.toThrow(/bot_check_failed/);
    await expect(t.action(api.botCheck.verify, { ...check, token: "" })).rejects.toThrow(/bot_check_failed/);
    await expect(t.mutation(api.auth.signInWithUsernamePassword, login)).rejects.toThrow(/bot_check_required/);
  });

  it("lets people in when Cloudflare is down or the secret key is wrong", async () => {
    const t = await backend();
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const answer of [new Error("offline"), { success: false, "error-codes": ["internal-error"] }, { success: false, "error-codes": ["invalid-input-secret"] }]) {
      cloudflare(answer);
      await t.action(api.botCheck.verify, { purpose: "sign_in", who: "driver01", token: "x" });
      expect(await t.mutation(api.auth.signInWithUsernamePassword, login)).toMatchObject({ status: "complete" });
    }
    expect(logged).toHaveBeenCalledTimes(3);
  });

  it("a pass ends after five minutes and is then deleted", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t = await backend();
    cloudflare({ success: true });
    await t.action(api.botCheck.verify, { purpose: "sign_in", who: "driver01", token: "x" });
    vi.setSystemTime(Date.now() + 6 * 60_000);
    await expect(t.mutation(api.auth.signInWithUsernamePassword, login)).rejects.toThrow(/bot_check_required/);
    await t.mutation(internal.botCheck.purgeOld, {});
    expect(await t.run((ctx) => ctx.db.query("botPasses").collect())).toHaveLength(0);
  });

  it("demo logins can still be made while the check is on", async () => {
    const t = await backend();
    await expect(t.action(internal.seed.demoAccounts, { usernames: ["driver01", "driver02"] })).resolves.toBeDefined();
  });
});
