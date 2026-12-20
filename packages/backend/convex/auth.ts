import { setupConvexAuth } from "@convex-dev/auth/server";
import { setupEmailPassword } from "@convex-dev/auth/methods/email-password/server";
import { setupUsernamePassword } from "@convex-dev/auth/methods/username-password/server";

import { components, internal } from "./_generated/api";
import type { DefaultFunctionArgs, RegisteredMutation } from "convex/server";
import { ConvexError, v } from "convex/values";
import { env, internalMutation, mutation, type MutationCtx } from "./_generated/server";
import { legacyEmailDisabled } from "./lib/authEnvironment";
import { spendBotPass } from "./lib/botPass";
import { emailSettingsProblems } from "./lib/emailSettings";

/**
 * Sign-in methods:
 * - username + password: seeded demo and staff accounts (driver01, dispatcher, admin, …)
 * - email + password: tourists. Resend sends the email check and password-reset links.
 */
/**
 * Access tokens last 10 minutes (the library default is 1 minute). The web app gets a fresh token
 * with each page it renders, so with a 1-minute token nearly every page load also refreshed the
 * session from the browser, rotating the refresh token. Leaving a page before that answer arrived
 * lost the new token, and three lost in a row read as a stolen token and signed the person out.
 * Suspensions and roles are still checked on every call (requireProfile). Trade-off: after sign-out
 * the browser drops its token and the session cannot be refreshed, but a copied access token keeps
 * working until it expires, now up to 10 minutes instead of 1.
 */
const auth = setupConvexAuth({ component: components.auth, accessTokenTtlSeconds: 10 * 60 });
export const { signOut, refreshSession, isAuthenticated } = auth;

const { signUpWithUsernamePassword: usernameSignup, signInWithUsernamePassword: usernameSignin, changePassword } = setupUsernamePassword(auth, {
  component: components.authPassword,
  usernameComponent: components.authUsername,
}).attachUserCallbacks({ createUser: internal.users.createUser });

export { changePassword };

/** Sign-in with a Kadao username, after the bot check (when it is on). */
export const signInWithUsernamePassword = mutation({
  args: { username: v.string(), password: v.string() },
  handler: async (ctx, args) => {
    await spendBotPass(ctx, "sign_in", args.username);
    return await authHandler(usernameSignin)(ctx, args);
  },
});

/** The same sign-in for the demo seed, which has no browser to pass the bot check with. */
export const checkUsernameSignIn = internalMutation({
  args: { username: v.string(), password: v.string() },
  handler: authHandler(usernameSignin),
});

export const provisionUsernameAccount = internalMutation({
  args: { username: v.string(), password: v.string() },
  handler: authHandler(usernameSignup),
});

/** Email delivery requires a configured sender. Other backend functions can run independently. */
export const EMAIL_SIGN_IN_AVAILABLE = emailSettingsProblems(env).length === 0 && !legacyEmailDisabled();

/** The web app hosts the landing pages; they finish in the browser or hand off to the mobile app. */
const SITE_URL = (env.SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
// Same arguments as Resend's sendEmail; only the component name in the type differs.
const authEmailSender = internal.email.sendAuthEmail as unknown as typeof components.resend.lib.sendEmail;

const {
  signUpWithEmailPassword: emailSignup,
  completeSignUpWithEmailPassword,
  signInWithEmailPassword: emailSignin,
  startPasswordRecovery: emailRecovery,
  checkPasswordRecovery,
  completePasswordRecovery,
} = setupEmailPassword(auth, {
  component: components.authEmail,
  passwordComponent: components.authPassword,
  emailSender: {
    kind: "resend",
    sendEmail: authEmailSender,
    apiKey: env.RESEND_API_KEY ?? "",
    // Resend's shared test sender works before a domain is verified (delivers only to the Resend account's own address).
    from: env.AUTH_EMAIL_FROM ?? "Kadao <onboarding@resend.dev>",
  },
  urls: {
    signUp: `${SITE_URL}/validate-email`,
    changeEmail: `${SITE_URL}/confirm-email-change`,
    recovery: `${SITE_URL}/reset-password`,
  },
}).attachUserCallbacks({ createUser: internal.users.createUser });

// Re-register SDK implementations with Kadao's visibility and availability checks.
function authHandler<A extends DefaultFunctionArgs, R>(fn: RegisteredMutation<"public", A, R>) {
  return (fn as typeof fn & { _handler: (ctx: MutationCtx, args: A) => R })._handler;
}

export { completeSignUpWithEmailPassword, checkPasswordRecovery, completePasswordRecovery };

export const signInWithEmailPassword = mutation({
  args: { email: v.string(), password: v.string() },
  handler: async (ctx, args) => {
    await spendBotPass(ctx, "sign_in", args.email);
    return await authHandler(emailSignin)(ctx, args);
  },
});

export const signUpWithEmailPassword = mutation({
  args: { email: v.string(), password: v.string() },
  handler: async (ctx, args) => {
    if (!EMAIL_SIGN_IN_AVAILABLE) throw new ConvexError({ code: "legacy_email_unavailable" });
    await spendBotPass(ctx, "sign_up", args.email);
    return await authHandler(emailSignup)(ctx, args);
  },
});

export const startPasswordRecovery = mutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    if (!EMAIL_SIGN_IN_AVAILABLE) throw new ConvexError({ code: "legacy_email_unavailable" });
    await spendBotPass(ctx, "recovery", args.email);
    return await authHandler(emailRecovery)(ctx, args);
  },
});
