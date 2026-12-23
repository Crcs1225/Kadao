/// <reference types="vite/client" />
/** Test-only helpers. Lives outside convex/ so it is never deployed. */
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { registerEmail, registerResendStub, sentEmails } from "@convex-dev/auth/components/email/test";
import { convexTest } from "convex-test";

import { checkInQrText } from "@kadao/core";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob(["../convex/**/*.ts", "!../convex/**/*.test.ts"]);

export const DEMO_PASSWORD = "Bolinao-Demo-2026";
/** DEMO_STAFF_PASSWORD in vitest.config.ts: the privileged demo logins' password. */
export const STAFF_DEMO_PASSWORD = "Staff-Demo-Test-2026";
const PRIVILEGED = new Set(["admin", "superadmin", "lgu", "accountant"]);

/** Test backend with the Convex Auth components registered. */
export function emptyBackend() {
  const t = convexTest(schema, modules);
  registerCore(t);
  registerPassword(t);
  registerUsername(t);
  registerEmail(t);
  registerResendStub(t);
  return t;
}

export async function seededBackend() {
  const t = emptyBackend();
  await t.mutation(internal.seed.run, {});
  return t;
}

export type TestBackend = Awaited<ReturnType<typeof seededBackend>>;

/** Sign in as a seeded demo account (`tourist`, `driver01`, `dispatcher`, …). */
export async function signInAs(t: TestBackend, username: string, password = PRIVILEGED.has(username) ? STAFF_DEMO_PASSWORD : DEMO_PASSWORD) {
  const seeded = await t.run((ctx) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique());
  if (seeded && seeded.userId === null) await t.action(internal.seed.demoAccounts, { usernames: [username] });
  const signedIn = await t.mutation(api.auth.signInWithUsernamePassword, { username, password });
  const result =
    signedIn.status === "error" && signedIn.userError.error === "USER_NOT_FOUND"
      ? await t.mutation(internal.auth.provisionUsernameAccount, { username, password })
      : signedIn;
  if (result.status !== "complete") throw new Error(`sign-in failed: ${JSON.stringify(result.userError)}`);
  const as = t.withIdentity(sessionIdentity(result.tokens));
  await as.mutation(api.me.ensureProfile, {});
  return as;
}

/** Tenant-local (Manila, UTC+8) instant for HH:00 on the day `daysFromToday` days from now. */
export function manilaAt(daysFromToday: number, hour: number, now = Date.now()) {
  const d = new Date(now + 8 * 3600 * 1000 + daysFromToday * 24 * 3600 * 1000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour - 8);
}

/** A new tourist who signed up by email and opened the link (the only self sign-up path). */
export async function signUpTourist(t: TestBackend, email: string, password = "Sunset-at-Patar-42") {
  const client = t.withRequestMetadata({ ip: "203.0.113.9" });
  const started = await client.mutation(api.auth.signUpWithEmailPassword, { email, password });
  if (!started.success) throw new Error(`sign-up failed: ${JSON.stringify(started.userError)}`);
  const emails = await sentEmails(t);
  const code = emails.at(-1)?.text?.match(/\?code=([\w-]+)/)?.[1];
  if (!code) throw new Error("no sign-up link was emailed");
  const done = await client.mutation(api.auth.completeSignUpWithEmailPassword, { browserSecret: started.browserSecret, emailCode: code });
  if (done.status !== "complete") throw new Error(`confirm failed: ${JSON.stringify(done.userError)}`);
  const as = t.withIdentity(sessionIdentity(done.tokens));
  await as.mutation(api.me.ensureProfile, {});
  await as.mutation(api.me.saveOnboardingBirthday, { birthday: "1995-06-15" });
  await as.mutation(api.me.completeOnboarding, {});
  return as;
}

/**
 * Finishes a booking the way a partner does: the scan of the tourist's check-in QR at the end (checkIns.ts), after the
 * arrival scan (recorded here directly, for tests about what happens after the visit).
 */
export async function finishByScan(t: TestBackend, partner: { mutation: TestBackend["mutation"] }, table: "resortBookings" | "restaurantOrders" | "guideBookings", id: string) {
  const kind = ({ resortBookings: "stay", restaurantOrders: "food", guideBookings: "tour" } as const)[table];
  const token = await t.run(async (ctx) => {
    const docId = ctx.db.normalizeId(table, id);
    const doc = docId ? await ctx.db.get(table, docId) : null;
    if (!doc?.touristId) throw new Error(`no tourist ${table} ${id}`);
    if (doc.checkedInAt === undefined) await ctx.db.patch(table, doc._id, { checkedInAt: Date.now() });
    const pass = await ctx.db.query("checkIns").withIndex("by_kind_and_bookingId", (q) => q.eq("kind", kind).eq("bookingId", doc._id)).unique();
    if (pass) return pass.token;
    const fresh = "c".repeat(16) + Math.random().toString(16).slice(2, 18).padEnd(16, "0");
    await ctx.db.insert("checkIns", { tenantId: doc.tenantId, kind, bookingId: doc._id, touristId: doc.touristId, token: fresh, scannedAt: Date.now() });
    return fresh;
  });
  return await partner.mutation(api.checkIns.scan, { text: checkInQrText(kind, token) });
}

/** The hidden secret of a ride's QR, as the driver's scan of the passenger's QR supplies it (core tripRun.ts). */
export async function rideSecret(client: { run: <T>(fn: (ctx: any) => Promise<T>) => Promise<T> }, bookingId: string): Promise<string | undefined> {
  return await client.run(async (ctx) => (await ctx.db.get(bookingId))?.qrSecret);
}
