import { sessionIdentity } from "@convex-dev/auth/test";
import { sentEmails } from "@convex-dev/auth/components/email/test";
import { describe, expect, it } from "vitest";

import { seededBackend } from "../test/helpers";
import { api } from "./_generated/api";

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
  return { url, code: url.searchParams.get("code")!, to: last!.to };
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
  it("sign-up emails a link to the web landing page; opening it signs in as a new tourist", async () => {
    const t = await backend();
    const started = await t.mutation(api.auth.signUpWithEmailPassword, { email: EMAIL, password: PASSWORD });
    if (!started.success) throw new Error(JSON.stringify(started.userError));

    const { url, to } = await lastLink(t);
    expect(to).toEqual([EMAIL]);
    expect(`${url.origin}${url.pathname}`).toBe("http://localhost:3000/validate-email");

    // Not signed in until the link is opened.
    const signIn = await t.mutation(api.auth.signInWithEmailPassword, { email: EMAIL, password: PASSWORD });
    expect(signIn.status).toBe("error");

    const tourist = await signUpAndConfirmFrom(t, started);
    await tourist.mutation(api.me.ensureProfile, {});
    expect(await tourist.query(api.me.profile, {})).toMatchObject({ username: EMAIL, name: "maria", activeRole: "tourist", roles: ["tourist"] });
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
    const { url, code } = await lastLink(t);
    expect(`${url.origin}${url.pathname}`).toBe("http://localhost:3000/reset-password");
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
