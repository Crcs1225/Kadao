import { defineApp } from "convex/server";
import { v } from "convex/values";
import auth from "@convex-dev/auth/convex.config.js";
import authEmail from "@convex-dev/auth/components/email/convex.config.js";
import authPassword from "@convex-dev/auth/components/password/convex.config.js";
import authUsername from "@convex-dev/auth/components/username/convex.config.js";
import resend from "@convex-dev/resend/convex.config.js";

const app = defineApp({
  env: {
    CLERK_JWT_ISSUER_DOMAIN: v.optional(v.string()),
    KADAO_LEGACY_EMAIL_DISABLED: v.optional(v.string()),
    /** Resend API key (`npx convex env set RESEND_API_KEY re_...`). Without it, emails are not delivered. */
    RESEND_API_KEY: v.optional(v.string()),
    /** Resend webhook signing secret (Resend → Webhooks, pointed at <site>.convex.site/resend-webhook): delivery and bounce reports. */
    RESEND_WEBHOOK_SECRET: v.optional(v.string()),
    /** From address on a domain verified in Resend, e.g. `Kadao <hello@kadao.ph>`. */
    AUTH_EMAIL_FROM: v.optional(v.string()),
    /** Web app origin that the emailed links point at, e.g. `https://kadao.ph`. */
    SITE_URL: v.optional(v.string()),
    /** "true" on the hosted demo only: allows the super admin's "Reset demo data". Never set on production. */
    DEMO_MODE: v.optional(v.string()),
    /** Hosted demo only: password of the admin, super admin, LGU and accountant demo logins (12+ characters, not the shared demo password). */
    DEMO_STAFF_PASSWORD: v.optional(v.string()),
    /** Clerk Backend API key: lets "Delete my account" also delete the person's Clerk sign-in. */
    CLERK_SECRET_KEY: v.optional(v.string()),
    /** 32+ random characters: signs short-lived links to private files (claim and report photos, permits). */
    MEDIA_URL_SECRET: v.optional(v.string()),
    /** Cloudflare Turnstile (bot check on public forms and sign-ins): set both keys to turn it on. */
    TURNSTILE_SITE_KEY: v.optional(v.string()),
    TURNSTILE_SECRET_KEY: v.optional(v.string()),
    /** Optional: Expo access token, only if "enhanced push security" is turned on for the Kadao app in Expo. */
    EXPO_ACCESS_TOKEN: v.optional(v.string()),
    /** R-03: Semaphore API key. When set, trip notices to people without the Kadao app also go by SMS. */
    SEMAPHORE_API_KEY: v.optional(v.string()),
    /** Optional: the sender name approved by Semaphore (defaults to theirs). */
    SEMAPHORE_SENDER_NAME: v.optional(v.string()),
  },
});
app.use(auth);
app.use(authPassword);
app.use(authUsername);
app.use(authEmail);
app.use(resend);
export default app;
