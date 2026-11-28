import { defineApp } from "convex/server";
import { v } from "convex/values";
import auth from "@convex-dev/auth/convex.config.js";
import authEmail from "@convex-dev/auth/components/email/convex.config.js";
import authPassword from "@convex-dev/auth/components/password/convex.config.js";
import authUsername from "@convex-dev/auth/components/username/convex.config.js";
import resend from "@convex-dev/resend/convex.config.js";

const app = defineApp({
  env: {
    /** Resend API key (`npx convex env set RESEND_API_KEY re_...`). Without it, emails are not delivered. */
    RESEND_API_KEY: v.optional(v.string()),
    /** From address on a domain verified in Resend, e.g. `Bolinao Travel <hello@example.com>`. */
    AUTH_EMAIL_FROM: v.optional(v.string()),
    /** Web app origin that the emailed links point at, e.g. `https://app.example.com`. */
    SITE_URL: v.optional(v.string()),
  },
});
app.use(auth);
app.use(authPassword);
app.use(authUsername);
app.use(authEmail);
app.use(resend);
export default app;
