import { sessionIdentity } from "@convex-dev/auth/test";
import { sentEmails } from "@convex-dev/auth/components/email/test";
import { describe, expect, it } from "vitest";

import { DEMO_PASSWORD, seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { birthdayProblem } from "./lib/personalDetails";

/** A client request (the email component rate-limits by client IP), plus the backend for reading sent emails. */
async function backend() {
  const base = await seededBackend();
  return Object.assign(base.withRequestMetadata({ ip: "203.0.113.7" }), { base });
}
type Client = Awaited<ReturnType<typeof backend>>;

const EMAIL = "maria@example.com";
const PASSWORD = "Sunset-at-Patar-42";

/** The `code` query parameter of the last emailed link, and the link itself. */
async function lastLink(t: Client) {
  const emails = await sentEmails(t.base);
  const last = emails.at(-1);
  const href = (last?.text ?? last?.html)?.match(/https?:\/\/\S+\?code=[\w-]+/)?.[0];
  if (!href) throw new Error(`no link in ${JSON.stringify(last)}`);
  const url = new URL(href);
  return { url, code: url.searchParams.get("code")!, to: last!.to, html: last!.html };
}

async function signUpAndConfirm(t: Client) {
  const started = await t.mutation(api.auth.signUpWithEmailPassword, { email: EMAIL, password: PASSWORD });
  if (!started.success) throw new Error(JSON.stringify(started.userError));
  const { code } = await lastLink(t);
  const done = await t.mutation(api.auth.completeSignUpWithEmailPassword, { browserSecret: started.browserSecret, emailCode: code });
  if (done.status !== "complete") throw new Error(JSON.stringify(done.userError));
  return t.withIdentity(sessionIdentity(done.tokens));
}

describe("email accounts (Resend)", () => {
  it("requires account setup after a new tourist verifies their email", async () => {
    const t = await backend();
    const started = await t.mutation(api.auth.signUpWithEmailPassword, { email: EMAIL, password: PASSWORD });
    if (!started.success) throw new Error(JSON.stringify(started.userError));

    const { url, to, html } = await lastLink(t);
    expect(to).toEqual([EMAIL]);
    expect(`${url.origin}${url.pathname}`).toBe("https://kadao.test/validate-email");
    expect(html).toContain('src="https://kadao.test/kadao-icon.png"');
    expect(html).toContain(`href="${url.href}"`);
    expect(html).toContain("Verify email address");

    // Not signed in until the link is opened.
    const signIn = await t.mutation(api.auth.signInWithEmailPassword, { email: EMAIL, password: PASSWORD });
    expect(signIn.status).toBe("error");

    const tourist = await signUpAndConfirmFrom(t, started);
    await tourist.mutation(api.me.ensureProfile, { name: "Maria" });
    expect(await tourist.query(api.me.profile, {})).toMatchObject({
      username: EMAIL, name: "Maria", activeRole: "tourist", roles: ["tourist"], onboardingPending: true,
    });
    await expect(tourist.mutation(api.me.switchRole, { role: "tourist" })).rejects.toThrow(/onboarding_required/);
    for (const birthday of ["", "2000-02-31", "9999-01-01"]) {
      expect(await tourist.mutation(api.me.saveOnboardingBirthday, { birthday })).toBe("invalid_birthday");
    }
    expect(await tourist.mutation(api.me.saveOnboardingBirthday, { birthday: new Date().toISOString().slice(0, 10) })).toBe("underage");
    expect(birthdayProblem("2008-12-25", "2026-12-24")).toBe("underage"); // 18 tomorrow
    expect(birthdayProblem("2008-12-24", "2026-12-24")).toBeNull(); // 18 today
    expect(await tourist.query(api.me.profile, {})).toMatchObject({ onboardingPending: true });
    await expect(tourist.mutation(api.me.saveTravelInterests, { interests: ["beach"] })).rejects.toThrow(/onboarding_required/);
    expect(await tourist.query(api.me.deletionCheck, {})).toMatchObject({ blocker: null });
    await expect(tourist.mutation(api.me.completeOnboarding, {})).rejects.toThrow(/onboarding_required/);
    await tourist.mutation(api.me.saveOnboardingBirthday, { birthday: "2000-02-29" });
    expect(await tourist.query(api.me.profile, {})).toMatchObject({ onboardingPending: true, onboardingBirthdaySaved: true });
    await tourist.mutation(api.me.saveTravelInterests, { interests: ["beach", "festivals", "beach", "island_hopping"] });
    await tourist.mutation(api.me.completeOnboarding, {});
    await tourist.mutation(api.me.saveOnboardingBirthday, { birthday: "2001-01-01" });
    await tourist.mutation(api.me.ensureProfile, {});
    expect(await tourist.query(api.me.profile, {})).toMatchObject({ onboardingPending: false, travelInterests: ["beach", "festivals", "island_hopping"] });
    await tourist.mutation(api.me.saveTravelInterests, { interests: [] });
    expect(await tourist.query(api.me.profile, {})).toMatchObject({ travelInterests: [] });
    expect(await tourist.query(api.me.details, {})).toMatchObject({ birthday: "2000-02-29" });
  });

  it("a confirmed email account signs in with its password", async () => {
    const t = await backend();
    await signUpAndConfirm(t);
    const result = await t.mutation(api.auth.signInWithEmailPassword, { email: EMAIL, password: PASSWORD });
    expect(result.status).toBe("complete");
  });

  it("forgot password: the emailed link lets the user set a new password, and the old one stops working", async () => {
    const t = await backend();
    await signUpAndConfirm(t);

    const started = await t.mutation(api.auth.startPasswordRecovery, { email: EMAIL });
    if (!started.success) throw new Error(JSON.stringify(started.userError));
    const { url, code, html } = await lastLink(t);
    expect(`${url.origin}${url.pathname}`).toBe("https://kadao.test/reset-password");
    expect(html).toContain(`href="${url.href}"`);
    expect(html).toContain("Reset password");
    expect(await t.query(api.auth.checkPasswordRecovery, { browserSecret: started.browserSecret, emailCode: code })).toMatchObject({ success: true });

    const NEW_PASSWORD = "Hundred-Islands-77";
    const done = await t.mutation(api.auth.completePasswordRecovery, { browserSecret: started.browserSecret, emailCode: code, newPassword: NEW_PASSWORD });
    expect(done.status).toBe("complete");

    expect((await t.mutation(api.auth.signInWithEmailPassword, { email: EMAIL, password: PASSWORD })).status).toBe("error");
    expect((await t.mutation(api.auth.signInWithEmailPassword, { email: EMAIL, password: NEW_PASSWORD })).status).toBe("complete");
  });

  it("a reset link only works with the secret kept by the device that asked for it", async () => {
    const t = await backend();
    await signUpAndConfirm(t);
    await t.mutation(api.auth.startPasswordRecovery, { email: EMAIL });
    const { code } = await lastLink(t);
    const check = await t.query(api.auth.checkPasswordRecovery, { browserSecret: "someone-else", emailCode: code });
    expect(check.success).toBe(false);
  });
});

async function signUpAndConfirmFrom(t: Client, started: { success: true; browserSecret: string }) {
  const { code } = await lastLink(t);
  const done = await t.mutation(api.auth.completeSignUpWithEmailPassword, { browserSecret: started.browserSecret, emailCode: code });
  if (done.status !== "complete") throw new Error(JSON.stringify(done.userError));
  return t.withIdentity(sessionIdentity(done.tokens));
}

describe("account security", () => {
  it("change password works for email accounts and signs out the account's other sessions", async () => {
    const t = await backend();
    const phone = await signUpAndConfirm(t);
    const otherDevice = await t.mutation(api.auth.signInWithEmailPassword, { email: EMAIL, password: PASSWORD });
    if (otherDevice.status !== "complete") throw new Error("sign-in failed");
    const other = t.withIdentity(sessionIdentity(otherDevice.tokens));
    await phone.mutation(api.me.ensureProfile, {});
    expect(await other.query(api.me.profile, {})).not.toBeNull();

    const NEW_PASSWORD = "Hundred-Islands-77";
    expect(await phone.mutation(api.auth.changePassword, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD, signOutOtherSessions: true })).toEqual({ success: true });
    expect(await other.query(api.me.profile, {})).toBeNull();
    expect(await phone.query(api.me.profile, {})).not.toBeNull();
    expect((await t.mutation(api.auth.signInWithEmailPassword, { email: EMAIL, password: NEW_PASSWORD })).status).toBe("complete");
  });

  it("change password needs the current password", async () => {
    const t = await backend();
    const phone = await signUpAndConfirm(t);
    const r = await phone.mutation(api.auth.changePassword, { currentPassword: "not-my-password", newPassword: "Hundred-Islands-77" });
    expect(r).toMatchObject({ success: false, userError: { error: "INVALID_CREDENTIALS" } });
  });

  it("change password works for username accounts (demo and staff)", async () => {
    const t = await backend();
    const driver = await signInAs(t.base, "driver01");
    expect(await driver.mutation(api.auth.changePassword, { currentPassword: DEMO_PASSWORD, newPassword: "Hundred-Islands-77" })).toEqual({ success: true });
    expect((await t.mutation(api.auth.signInWithUsernamePassword, { username: "driver01", password: "Hundred-Islands-77" })).status).toBe("complete");
  });

  it("a suspended account sees its suspension but cannot use the app", async () => {
    const t = await backend();
    const tourist = await signInAs(t.base, "tourist");
    await t.base.run(async (ctx) => {
      const p = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique();
      await ctx.db.patch("profiles", p!._id, { suspended: true });
    });
    expect(await tourist.query(api.me.profile, {})).toMatchObject({ suspended: true });
    await expect(tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null })).rejects.toThrow(/suspended/);
  });

  it("forgot password for an unknown email does not send anything", async () => {
    const t = await backend();
    const r = await t.mutation(api.auth.startPasswordRecovery, { email: "nobody@example.com" });
    expect(r.success).toBe(false);
    expect(await sentEmails(t.base)).toHaveLength(0);
  });
});

describe("display names (seen by drivers and dispatchers)", () => {
  it("without a name the profile is 'Guest', never the email's local part", async () => {
    const t = await backend();
    const tourist = await signUpAndConfirm(t);
    await tourist.mutation(api.me.ensureProfile, {});
    const me = await tourist.query(api.me.profile, {});
    expect(me?.name).toBe("Guest");
    expect(me?.name).not.toContain("maria");
  });

  it("the sign-up name is cleaned: control characters removed, spaces collapsed, at most 40 characters", async () => {
    const t = await backend();
    const tourist = await signUpAndConfirm(t);
    await tourist.mutation(api.me.ensureProfile, { name: "  Ana\u0000\u202E  Reyes   " + "x".repeat(60) });
    const name = (await tourist.query(api.me.profile, {}))!.name;
    expect(name.startsWith("Ana Reyes ")).toBe(true);
    expect(name.length).toBeLessThanOrEqual(40);
    expect(name).not.toMatch(/[\u0000\u202E]/);
  });

  it("a later name cannot rename an existing profile", async () => {
    const t = await backend();
    const tourist = await signUpAndConfirm(t);
    await tourist.mutation(api.me.ensureProfile, { name: "Maria" });
    await tourist.mutation(api.me.ensureProfile, { name: "Someone Else" });
    expect((await tourist.query(api.me.profile, {}))!.name).toBe("Maria");
  });

  it("the driver's offer shows the sign-up first name", async () => {
    const t = await backend();
    const tourist = await signUpAndConfirm(t);
    await tourist.mutation(api.me.ensureProfile, { name: "Maria Santos" });
    await tourist.mutation(api.me.saveOnboardingBirthday, { birthday: "1995-06-15" });
    await tourist.mutation(api.me.completeOnboarding, {});
    const driver = await signInAs(t.base, "driver01");
    await driver.mutation(api.dispatch.goOnline, {});
    const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
    expect((await driver.query(api.dispatch.driverHome, { onDate: today })).offer?.touristFirstName).toBe("Maria");
  });
});
