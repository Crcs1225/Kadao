# Security

Owner: @Marc · Status: Proposed · Last reviewed: 2026-12-10

## Principles

1. **Least privilege per role.** Permissions are defined once in `packages/core/src/roles.ts` and enforced by auth helpers in every public Convex function. Tests assert allow and deny per function.
2. **Server is the gate.** Hidden UI is not authorization. Clients cannot touch tables directly; every read and write is a Convex function that derives the caller from `ctx.auth` and checks role and tenant.
3. **Money and rules are tamper-evident.** Append-only ledger and audit log; versioned fare tables.
4. **Collect less.** Location only during an active trip or SOS. Documents visible only to admin (and LGU viewer where agreed).

## Authentication

**The table is the target. Today (2026-12-10):** the website uses Clerk (email, Google; two-factor if the person turns it on) plus Kadao usernames for staff and drivers; the phone app only takes Kadao usernames (R-16); two-factor is not enforced for staff (SEC-14).

| Surface | Method |
| --- | --- |
| Mobile (tourist, driver, guide) | Phone number + SMS OTP; optional email later |
| Web (resort, dispatcher, admin, LGU, accountant) | Email + password **with mandatory TOTP 2FA** for admin, accountant, dispatcher |
| Worker | Service role key, server-side only |

**Demo MVP (now):** tourists sign up with email + password (Convex Auth `email-password`); Resend sends the email-check link and the 10-minute password-reset link. Each link works only together with a secret kept on the device that started the flow, and the email component rate-limits by client IP. "Forgot password" shows the same message whether or not the email has an account. Seeded demo and staff accounts use username + password and have no self-service reset (admin reset, week 3).

- Username accounts become profiles only when they are seeded or admin-created: a self-made username account gets `username_signup_closed`, so every self sign-up goes through the email check. The web session route allows only username sign-in (staff); it refuses sign-up.
- Password attempts (sign-in, change password) are rate-limited per account: 5 quickly, then 1 per minute. Successful sign-ins count too, so a demo account signed in and out many times in a few minutes gets "Too many attempts" for about a minute.
- Change password requires the current password and signs out the account's other sessions.
- The mobile app routes by role and suspension; the server still checks every call. A driver who signs out is checked out of the queue first.
- **Password policy (new passwords):** the server (Convex Auth) requires 10–100 characters, no leading or trailing spaces, and rejects the most common passwords; this cannot be configured. The apps add, from `packages/core/src/password.ts`: no part of the user's email, name or the app's name. There are no forced symbol or uppercase rules (NIST guidance); variety only raises the strength meter. A live checklist and a Weak / Fair / Good / Strong meter show on sign-up, reset password and change password (mobile and web), and submit stays disabled until the required rules pass. The "no personal words" rule is checked in the app only, because the server cannot be extended.
- **Display names:** a tourist's name comes from the first name typed at sign-up (cleaned, at most 40 characters), or "Guest". It is never derived from the email, because drivers and dispatchers see it.
- **One account per email:** emails are compared case-insensitively. If two sign-ups for the same email race, only the first confirmed link wins; the other gets `EMAIL_TAKEN`. Confirming needs the inbox, so nobody can take over someone else's email. Unconfirmed sign-ups leave an empty `users` row (cleanup job: later).
- **Email links:** an intercepted `kadao://` link or web link is useless on another device, because completing it needs the secret kept by the phone that started the flow.
- **Bot check (SEC-01, 2026-12-16):** with both `TURNSTILE_` keys set, each public form and each username or legacy email sign-in, sign-up and reset needs a fresh Cloudflare Turnstile answer. `botCheck.verify` checks it and leaves a pass for that purpose and person (hashed, five minutes, one try; `convex/lib/botPass.ts`). A wrong password uses the pass up. If Cloudflare is down or the secret key is wrong, people get through and it is logged; the rate limits still apply.
- **Accepted risk (library behavior):** the sign-up, sign-in and recovery API responses reveal whether an email has an account (`EMAIL_TAKEN`, `USER_NOT_FOUND`, `EMAIL_NOT_FOUND`). The app's screens show neutral messages, and attempts are rate-limited per IP and per account.
- **Deploy requirement:** set `SITE_URL` on every cloud deployment. Without it, emailed links point to `http://localhost:3000`.

- Sessions: short-lived access token (10 min since 2026-12-08: with 1 min, page loads raced the refresh-token rotation and signed people out), refresh token rotation; revoke all sessions on suspension. A copied access token stays valid until it expires; every call still checks suspension and role.
- OTP rate limits: 5 requests / phone / hour; lockout after 5 failed codes.
- New roles (driver, guide, resort, dispatcher, admin, LGU, accountant) are **granted by an approver**, never self-assigned. Self sign-up only creates `tourist`.

## Authorization matrix

Source of truth: `PERMISSIONS` in `packages/core/src/roles.ts`. Highlights:

| Rule | Enforced by |
| --- | --- |
| Tourists see only their own bookings, reports, credit | Query filters by the caller's profile id from `ctx.auth`, never an argument |
| Drivers receive offers only when `approved`, documents valid, not suspended | Offer mutation candidate query (internal) |
| Dispatchers cannot change fares or fees | No grant on settings tables |
| LGU viewer is read-only | Only `SELECT` on approved views |
| Accountant sees refund requests and payment refs only | Dedicated view; no access to bookings beyond refund context |
| Completed trips cannot be edited without an audit entry | Trigger writes `audit_log`; direct `UPDATE` denied |
| Restaurant owners manage only their own listing and menu | `restaurant:manage_listing`; every write looks up the owner's restaurant from the session, another restaurant's dish is reported as not found; listings are public only after admin approval (`verification:manage`, audited) |
| Resorts cannot set their own tier | Tier is computed from `business_permits` verified by admin |
| Only a super admin opens the data console | `data:browse` / `data:edit` (only `super_admin`); the web proxy also refuses `/admin/data` for other roles |
| Nobody can grant themselves super admin | Granted by the internal mutation `data:grantSuperAdmin` (dashboard or CLI; logged as `role.grant`), or by an existing super admin's email invitation (decided 2026-12-07): the invitee accepts with that verified email through Clerk, the inviter must still be an active super admin, and it is audited (`user.invite_sent`, `user.invite_accepted`). A super admin who joined by invitation can remove only the access they granted themselves |
| The All records page never edits money, trips or records | Writes only to reference tables (`data.ts` `TABLES` with `fields`); ledger, payments, audit log, bookings, offers, queues are read-only; deletes refused while a row is still used |
| Cash-outs never edit credit directly | `refund:process` (admin, super admin, accountant); only `debit_cash_refund` ledger rows via `refunds.ts`, amount ≤ balance, transfer reference required, audited; account numbers shown only to refund staff and masked in the activity log |
| Staff never handle their own money | `own_payment`, `own_cashout`: nobody confirms their own QR payment, sends their own cash-out, gives themselves promo credit, records their own driver pay, pays out their own business, sends their own refund, or decides their own stay refund or claim |
| Sales are read-only reports | `sales:view` (admin, super admin); no mutation in `convex/sales.ts`; payment references are shown shortened |
| Admins read the activity log; nobody edits it | `audit:view` (admin, super admin); no mutation writes to `auditLog` except `audit()` |
| Onboarding records | A driver or guide account without a record registers its own details as **pending** (`dispatch.registerDriver`, `guides.register`); only the admin approves. Resort owners are linked by the admin (`admin.assignResortOwner`, audited) |
| Who manages whose account | Admins manage every account except admins and super admins; the super admin also manages (suspends, renames) admins; nobody manages a super admin or their own account (`canManage` in `adminUsers.ts`) |
| Only the super admin resets demo data | `demo:reset` is a super-admin permission; the web proxy also refuses `/admin/demo` for other roles; still needs `DEMO_MODE=true` on the deployment |
| Privileged demo logins never use the shared demo password on a hosted demo | Admin, super admin, LGU and accountant demo accounts use `DEMO_STAFF_PASSWORD` (or are not created); their one-click buttons are left out of production builds |
| A changed payout account cannot redirect money quietly | `payouts.setAccount` holds payouts 48 h after a change (`payout_account_on_hold`) and notifies the owner and admins |
| Browser hardening | Headers in `apps/web/next.config.ts`: `X-Frame-Options: DENY`, CSP `frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'`, HSTS, `nosniff`, a strict referrer policy and a permissions policy. A script-src CSP needs nonces first (Clerk, Convex, Next inline scripts) |

**Script CSP trade-off (recorded 2026-12-07).** The web app sends no `script-src` policy yet. A strict one needs a fresh nonce per request (made in `middleware.ts` and passed to Next, Clerk and Convex), and in Next.js a nonce makes every page render on each request: no static pages and no CDN caching, so pages are slower and hosting costs more. Until launch traffic shows what that costs, cross-site scripting is held off by: React escaping everything it renders, no `dangerouslySetInnerHTML` anywhere in `apps/web/src`, no third-party scripts besides Clerk, and the CSP directives above (no plugins, no framing, no `<base>` or form hijacking). Revisit before the public launch, or at once if a page ever needs to render HTML from users or a new third-party script is added.

**Google ads on the blog (2026-12-28, owner's decision).** `adsbygoogle.js` is the one other third-party script. It loads only under `/blog`, only after the visitor allows ads, and only with `NEXT_PUBLIC_BLOG_ADS=true`. Leaving the blog is then a full page load (`apps/web/src/features/blog/blog-ads.tsx`), so the script never runs on sign-in, booking, payment or console pages. What remains: a signed-in visitor who allows ads reads the blog with Google's script on the same page as their session. Do not add ad code anywhere else.

## Data protection

- TLS everywhere. Database encryption at rest (provider default).
- Documents and report photos in Convex file storage; URLs issued only by authorized queries. They expire only when `MEDIA_URL_SECRET` is set (shown in Platform Health).
- PII never in logs, analytics events or URLs. Use IDs.
- All records page: phone numbers, trip codes, pick-up text, SOS coordinates, payment references, payout accounts, license and OR/CR numbers, document and report photo ids and resort messages are hidden. **A new personal field must be added to `masked` in `data.ts`:** fields are visible unless listed. They are not searchable, filterable or sortable, are exported as `[hidden]`, and each reveal writes a `data.reveal` audit entry.
- CSV exports prefix cells starting with `= + - @` so spreadsheets never run them as formulas.
- Phone numbers masked between tourist and driver where possible (show first name + plate; contact via in-app call relay later).
- Backups: the target is daily, 30-day retention, with a restore tested once per phase. **Not turned on yet (R-04).**

## Payments

- No card or wallet credentials touch our servers; hosted checkout only.
- Webhooks: verify signature, check amount and currency against our `payments` row, idempotent on provider reference.
- Refunds can only target the original payment account recorded by the provider.
- **Manual QR payments (until a gateway, decided 2026-12-07):** customers pay Kadao's own GCash or Maya QR and send the wallet reference. Nothing is paid until an admin (`payment:confirm`) finds the money in the wallet and confirms; the server, never the client, computes the amount due, and a confirmation whose amount no longer matches is refused (`manual_payment_amount_changed`). A reference number can pay only one booking (a rejected one can be sent again). Only the Super Admin (`payment:configure`) changes the QR codes, and every change, confirmation and rejection is in the audit log. Payment screenshots are private files (signed, expiring links for the admin only). Risk to watch: a customer sending a fake reference; the admin must match the amount and reference in the wallet app, not trust the screenshot.

## Secrets

- Never committed. `.env*` is git-ignored; `.env.example` lists names only.
- Mobile and web hold only the public Convex deployment URL. Secrets live in Convex environment variables (`npx convex env set`).
- Rotate keys on staff changes and at least every 6 months.

## Threat model (STRIDE, top risks)

| Threat | Example | Mitigation |
| --- | --- | --- |
| Spoofing | Fake driver signs up | Admin approval after checking the license and OR/CR |
| Tampering | Modified app accepts after timeout / skips queue | Server-owned `expires_at`, transactional accept |
| Tampering | Client sends lower fare | Server recomputes quote from versions in force |
| Repudiation | Driver denies overtime | Overtime confirmed by both parties in app, stored as trip event |
| Information disclosure | Tourist data leaked to other tourists | `convex-test` allow/deny tests per public function; pen test before launch |
| Information disclosure | Driver documents exposed | Storage URLs only from admin-only queries |
| Denial of service | OTP SMS pumping | Rate limits, Cloudflare Turnstile on web and phone (SEC-01), country restriction (+63) |
| Elevation of privilege | User grants self admin | Role grants only via admin RPC with audit |
| Fraud | Off-app cash deals | Fee paid online, reports with photos, suspension rules |
| Fraud | Refund abuse | Refund only to original account, flagging, accountant review |

## Secure development

- Dependency audit (`npm audit --omit=dev`) in CI; high/critical blocks release unless an exception is documented.
- Code review required for changes to `roles.ts`, `convex/lib/auth.ts`, payments, ledger, auth.
- Run the [security-review skill](../skills/security-review.md) on every PR that touches those areas.
- Pre-launch: external penetration test of web, API and mobile.
