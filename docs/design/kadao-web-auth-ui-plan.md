# Kadao web authentication UI implementation plan

## Design sources

All three HTML drafts were fetched from Superdesign project `f2afe678-7351-438d-8382-fba85977df3b`.

| Screen | Draft ID | Layout to carry into Kadao |
| --- | --- | --- |
| Kadao Login Page | `0a70e548-9bea-4a68-b30b-09fb162cb3a9` | Desktop split with a blue branded panel and a light form area. Compact branding above the form on mobile. Large welcome heading, rounded inputs with leading icons, password visibility, recovery link, and clear primary action. |
| Kadao Sign Up · Multi-Step Auth Flow | `45f5b4d0-0045-4d90-9102-f6065c5afbfc` | Centered card on the soft background, four role cards with selected states, account details with password feedback, then an inbox verification step. Keep Back and Continue positions stable across steps. |
| Kadao · Multi-step Password Reset | `f2263150-3e6d-4c1f-8959-821dc8c4f810` | Compact brand header, desktop reassurance panel beside the form, and a step indicator. The password step pairs new and confirm inputs with a strength meter and requirements checklist. Stack the checklist after the fields on mobile. |

## Shared UI

1. Build the auth shell under `apps/web/src/features/auth`. Use the existing Kadao icon, Plus Jakarta Sans, cream background, blue primary, accent color, border and radius tokens from `apps/web/src/app/globals.css`. Keep the brand panel optional inside the shell to support the centered signup layout.
2. Reuse Kadao's existing Card and status components. Add only the shadcn components needed by the flows under `apps/web/src/components/ui` and style them with Kadao's tokens. Start with Button, Input, Field, Input OTP and Radio Group. Use the shared password checks and accessible error text. Keep the OTP as one pasteable input with visual slots. [shadcn Field](https://ui.shadcn.com/docs/components/base/field) · [shadcn Input OTP](https://ui.shadcn.com/docs/components/base/input-otp)
3. Use the current icon set and approved Kadao assets. Support narrow screens, keyboard focus, password managers, reduced motion, and visible pending and error states. Show social login controls only for providers that are configured and tested.

## Sign in

- Adapt `apps/web/src/app/sign-in/page.tsx` and its existing staff form to the shared shell. Keep an explicit username sign-in route or mode for existing staff. Preserve the existing demo visibility flag.
- Replace the prebuilt view behind `apps/web/src/app/sign-in/clerk/[[...flow]]/page.tsx` with a shadcn form using Clerk Core 3. Use Clerk's configured factors for password, email code, device verification and any required MFA. Keep CAPTCHA and session tasks connected where the provider requires them. Treat session persistence as an account security setting and expose a Remember me control only if that behavior is supported. [Clerk email/password flows](https://clerk.com/docs/guides/development/custom-flows/authentication/email-password) · [Clerk device trust](https://clerk.com/docs/guides/development/custom-flows/authentication/device-trust)
- Complete sign-in through the existing `/console` handoff and validated tourist return path. Keep Console routing, roles, suspension and identity ownership enforced by Convex.

## Sign up

- Replace the prebuilt view behind `apps/web/src/app/sign-up/clerk/[[...flow]]/page.tsx` with role selection, account details and email verification stages. Tourist selection leads to self-service signup. Driver, resort and guide selection leads to established onboarding or a contact action where a public onboarding route is unavailable. Keep role selection as an intent and require approval for access to partner consoles.
- Collect the name, email and required sign-in fields. Where Kadao requires a phone number for bookings, use the existing account or booking flow to collect it. Give the password and its confirmation accessible labels and feedback. Link terms and privacy pages where consent is collected.
- Adapt the draft's inbox screen to Clerk email code verification, including resend, change-email and expired-code handling. After successful verification, activate the session and create the tourist profile through the existing Convex handoff. [Clerk email verification flow](https://clerk.com/docs/guides/development/custom-flows/authentication/email-password)

## Password reset

- Add a dedicated web Clerk recovery screen under `/sign-in/clerk/recover` and link it from the Clerk form. Preserve the existing `/reset-password` and `/validate-email` mobile handoffs.
- Use the three visible stages represented by the draft. Request a code, verify it, then set and confirm the new password. Replace the draft's security-question field with Clerk's verification state. Show neutral feedback for unknown accounts and handle resend, expiration and retries. Use the configured Clerk password policy for the checklist and let Clerk validate the final submission. [Clerk forgot-password flow](https://clerk.com/docs/guides/development/custom-flows/authentication/forgot-password)
- Send successful resets through the appropriate sign-in or complete-session handoff. Keep email codes, passwords and reset state out of URLs, logs and browser storage.

## Implementation and verification order

1. Land and validate the auth fixes before replacing the current views.
2. Add the shared auth shell and rebuild sign-in. Exercise both Clerk and existing staff sign-in, the validated return path and sign-out with both provider sessions present.
3. Build signup and then recovery. Verify keyboard navigation, paste and autofill, wrong and expired codes, resend, mobile redirects, duplicate accounts and the absence of privilege grants from role cards.
4. Check the reference layouts at phone and desktop widths, run web lint and the Webpack production build, and exercise all three flows against a matching Clerk and Convex test instance in a Netlify preview before enabling the UI in production.
