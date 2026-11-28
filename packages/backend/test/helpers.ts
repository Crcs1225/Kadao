/// <reference types="vite/client" />
/** Test-only helpers. Lives outside convex/ so it is never deployed. */
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { registerEmail, registerResendStub } from "@convex-dev/auth/components/email/test";
import { convexTest } from "convex-test";

import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob(["../convex/**/*.ts", "!../convex/**/*.test.ts"]);

export const DEMO_PASSWORD = "Bolinao-Demo-2026";

/** A seeded test backend with the Convex Auth components registered. */
export async function seededBackend() {
  const t = convexTest(schema, modules);
  registerCore(t);
  registerPassword(t);
  registerUsername(t);
  registerEmail(t);
  registerResendStub(t);
  await t.mutation(internal.seed.run, {});
  return t;
}

export type TestBackend = Awaited<ReturnType<typeof seededBackend>>;

/** Sign in as `username` (a seeded demo account, or a new tourist signed up on the fly). */
export async function signInAs(t: TestBackend, username: string, password = DEMO_PASSWORD) {
  const seeded = await t.run((ctx) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique());
  if (seeded && seeded.userId === null) await t.action(internal.seed.demoAccounts, { usernames: [username] });
  const signedIn = await t.mutation(api.auth.signInWithUsernamePassword, { username, password });
  const result =
    signedIn.status === "error" && signedIn.userError.error === "USER_NOT_FOUND"
      ? await t.mutation(api.auth.signUpWithUsernamePassword, { username, password })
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
