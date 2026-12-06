# Kadao development authentication migration to Clerk

This plan targets the user-selected Clerk application `app_3N3ahm7XvDS5Au6DNEwvBce9lCW` in development. Do not initialize or replace production authentication until the owner approves a separate production cutover.

## Existing system

- Convex Auth owns email/password and staff username/password sessions; profiles reference a Convex `users` ID. Roles and authorization are enforced against Convex profiles.
- Next.js uses the Convex Auth server provider, `/auth/*` handlers and `proxy.ts`; the Expo app stores Convex Auth sessions in secure storage. The web pilot can run alongside legacy Convex Auth. Expo continues to use its existing credentials.
- Booking/payment retry keys depend on authenticated identity. Existing role records, tenant ownership, suspensions, and profile IDs must remain authoritative in Convex.

## Identity and data migration

1. Inventory development accounts, whether they have verified email, usernames, OAuth identities and password-hash formats without exposing secrets or personally identifying exports. The production Convex target is currently empty; verify that again immediately before any future cutover.
2. Use Clerk's supported migration tooling or Backend API with deterministic external IDs referring to existing Convex profile IDs. Establish one-to-one links through a trusted, audited administrative migration process (`me.linkClerkAccount`). Never link or grant a role based solely on an email address or username supplied by a client.
   - **Exception for tourists (decided 2026-12-06):** `me.ensureProfile` links a Clerk sign-in automatically to the earlier email account with the same email when all hold: Clerk reports the email **verified**; that account's username is the email (verified at sign-up); it holds **only the tourist role**; it is not linked to another Clerk user. The link is audited (`account.clerk_linked`) and the tourist is notified. Any other case (staff, driver, guide, business, already linked) still gets `profile_reserved` and is linked by an admin.
   - Deleting a Kadao account also deletes the Clerk user when the deployment has `CLERK_SECRET_KEY`.
3. Determine whether current password hashes can be imported. If not, use verified email OTP/password recovery or a separately verified staff onboarding flow; never export plaintext passwords. Test username-only drivers and staff explicitly.
4. Preserve OAuth identities where applicable; inventory whether any exist first. Reconnect any unsupported social identities through a verified process. Existing bookings and other records continue referencing their original profile IDs.

## Development implementation and verification

1. Authenticate the Clerk CLI and use only the selected application. Set up a dedicated development instance and connect its issuer to a development Convex deployment. Keep all keys in ignored environment files; never copy development credentials to production.
2. Add Clerk's Next.js provider and Convex's Clerk client integration for the web pilot. Plan Expo separately. Update sign-in, OTP verification, sign-out, account settings, secure token storage and deep-link behavior. Preserve the Kadao theme and existing role-specific navigation.
3. Update backend profile lookup to resolve a verified Clerk identity through the trusted link. Existing admin-managed role permissions, tenant isolation, suspension checks, and idempotency scopes remain server-enforced. New, verified tourists receive tourist-only profiles. Preserve current authentication for the planned transition until explicitly removed.
4. Update route protection and server token handling; verify all protected paths, public routes, redirects and role boundaries. Ensure access tokens are not exposed in URLs or logs.
5. Test web and mobile sign-in/out and recovery, OTP errors and expiry, expired sessions, cross-device access, existing-profile ownership, unauthorized role escalation, suspended users, and booking/payment retries. Test Netlify's deployed preview as well as local development.

## Session cutover and rollback

Rehearse with a copied, isolated development dataset. Check session expiry and require reauthentication as necessary; do not silently trust an existing browser session across providers. Enable Clerk behind an explicit development-only rollout control, retain the old provider during verification, and document how to revert without deleting profiles or bookings. Confirm MFA availability and the policy for privileged accounts before production.

## Production gate

Production deployment, DNS changes, account imports, removal of Convex Auth and changes to Clerk production settings require a reviewed cutover plan and explicit approval. Confirm the backend, data, verification methods, backups, credentials and rollback first. Cloudflare Email Routing is independent of Clerk: verify the existing DNS records and forwarding destination before changing MX or SPF records.
