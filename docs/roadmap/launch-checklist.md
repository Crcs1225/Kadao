# Launch checklist and backlog

Owner: @Marc · Last reviewed: 2026-12-10

Everything needed before Kadao goes to production: accounts, credentials, domain, settings, legal and the remaining code work. Tick items as they are done. Prices are approximate; check the provider before paying.

Related: [phase-0 blockers B-01..B-07](phase-0-demo-mvp.md), [open questions Q1..Q17](../product/open-questions.md), [P1-19 launch readiness](phase-1-pilot-mvp.md), [security](../security/security.md).

## 0. Order of work

1. **Decide the domain name and buy it** (§2). Everything else (email, web address, store IDs, privacy policy URL) depends on it.
2. **Create the provider accounts** (§1) and store the keys in a password manager. Never in the repo or chat.
3. **Hosted demo** ✅ (staging, kadao.vercel.app), for presenting to the LGU and partners. Steps: [docs/demo/deploy.md](../demo/deploy.md). Use a **separate Convex project** for production later; the demo one has demo accounts and DEMO_MODE.
4. **Legal and agreements** in parallel (§5): driver contracts, LGU, privacy, business registration. These take the longest.
5. **Payments and SMS** (§1) once the business is registered; providers require it.
6. **Production setup** (§3, §4), then the security items (§6) and the launch dry run (§8).
7. **Pilot readiness backlog** (§10): the remaining product and operations work, in order.

## 1. Accounts and credentials

| # | Account | Needed for | Cost (approx.) | Credential to store | Status |
| --- | --- | --- | --- | --- | --- |
| C-01 | Domain registrar (Cloudflare, Namecheap or Porkbun) | `kadao.<tld>` | ~$10–15/yr for .com; .ph costs more | Registrar login + 2FA | ✅ kadao.app |
| C-02 | **Resend** | Sign-up and password-reset email | Free: 3,000/month, 100/day | `RESEND_API_KEY` (one per deployment) | ◐ the domain is in DNS (DKIM, DMARC). Check in Resend that it says "Verified" |
| C-03 | **Convex** (team account) | Backend: dev, demo and production deployments | Free tier to start; check paid plan before launch | Login + 2FA; `CONVEX_DEPLOY_KEY` for CI | ✅ staging and production deployments, deployed by CI |
| C-04 | Web hosting (e.g. Vercel) | Web consoles and email-link pages | Free hobby tier for the demo; paid for commercial use | Login + 2FA | ✅ production on Netlify, staging on Vercel |
| C-05 | Expo / EAS | Android and iOS builds, signing keys, push | Free tier to start | Login + 2FA; EAS manages the signing keys | ◐ an account exists on this computer; the owner still has to choose which account will own the app and its signing key |
| C-06 | Google Play Console | Android app on the Play Store | $25 one-time | Login + 2FA | ☐ |
| C-07 | Apple Developer Program | iOS app (optional for the pilot) | $99/yr | Login + 2FA | ☐ |
| C-08 | Payment gateway (candidate: GanapPay; PayMongo or Xendit as fallback). Last step before the demo (Q18) | Booking-fee payment by GCash / Maya (Q8, B-05) | Per-transaction fee; needs a registered business | Secret key + webhook signing secret | ☐ |
| C-09 | SMS provider (Semaphore) | Phone sign-in codes and alerts (Phase 1) | ~₱0.50 per SMS; sender name registration | API key; approved sender name | ☐ |
| C-10 | Push notifications (Expo push → FCM / APNs) | Driver offer alerts when the app is closed | Free | FCM key (Android), APNs key (iOS) via EAS | ☐ |
| C-11 | Error monitoring (e.g. Sentry), optional | Crash and error alerts | Free tier | DSN | ☐ |
| C-12 | Support inbox and phone | `support@`, `hello@`; support during pilot hours | Email hosting via domain provider | — | ◐ support@kadao.app is published and mail for the domain is routed by Cloudflare. Send a test mail, and decide who answers |
| C-13 | GitHub (or similar) repo | Code hosting, CI | Free | Repo secrets for CI | ✅ GitHub with CI, staging tests and production checks |

## 2. Domain and DNS

- [x] **D-01** Bought: `kadao.app`. ~~Choose the TLD (`kadao.ph`, `kadao.com`, `kadao.app`, …) and buy it with 2FA on the registrar account.~~
- [x] **D-02** Web: point the domain (e.g. `kadao.ph` or `app.kadao.ph`) at the web host. HTTPS is required.
- [ ] **D-03** Resend: the DNS records (DKIM, SPF, DMARC) are in place (checked 2026-12-16). Check that Resend shows the domain as "Verified".
- [ ] **D-04** Sender address, e.g. `Kadao <hello@kadao.ph>`. Set it as `AUTH_EMAIL_FROM` (§3).
- [ ] **D-05** Mailboxes for `support@` and `hello@` (replies to sign-up emails land there).
- [ ] **D-06** App links: host `/.well-known/assetlinks.json` (Android) and `apple-app-site-association` (iOS) so email links open the app directly over `https://` instead of the `kadao://` hand-off page (see SEC-08).
- [ ] **D-07** Store ID: keep `ph.kadao.app` or change it to `app.kadao` to match the domain. **Must be final before the first store upload; it cannot change afterwards.**

## 3. Settings per deployment

The backend refuses to deploy to any cloud deployment while the three email settings are missing or unsafe (`convex/lib/emailSettings.ts`).

| Setting | Where | Local dev | Hosted demo | Production |
| --- | --- | --- | --- | --- |
| `SITE_URL` | Convex env | default `http://localhost:3000` | web demo `https://…` | `https://<domain>` |
| `RESEND_API_KEY` | Convex env | set ✅ | demo key | production key |
| `AUTH_EMAIL_FROM` | Convex env | default test sender | `Kadao <hello@<domain>>` | `Kadao <hello@<domain>>` |
| `NEXT_PUBLIC_CONVEX_URL` | Web host | `http://127.0.0.1:3210` | demo Convex URL | production Convex URL |
| `NEXT_PUBLIC_APP_SCHEME` | Web host | `kadao` | `kadao` | `kadao` |
| `NEXT_PUBLIC_DEMO_LOGINS` | Web host | (dev shows them) | `true` | **unset** |
| `DEMO_MODE` | Convex env | (local allows reset) | `true` | **unset** ("Reset demo data" stays disabled) |
| `EXPO_PUBLIC_CONVEX_URL` | EAS build profile | PC LAN IP | demo Convex URL | production Convex URL |
| Payment keys (`PAYMENT_*`) | Convex env | — | sandbox | live (C-08) |
| `SEMAPHORE_API_KEY` | Convex env | — | — | set to turn on the SMS fallback for ride notices (R-03, C-09) |
| `SEMAPHORE_SENDER_NAME` | Convex env | — | — | optional: the sender name Semaphore approved |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Convex env | — (or Cloudflare's test keys) | — (only Cloudflare's always-pass test keys: the staging tests send a dummy answer) | set both to turn on the bot check (SEC-01), after the app build that has it is out |

Set Convex values with `npx convex env set NAME value --prod` (or the demo deployment). Never commit them; `.env.local` files are git-ignored.

## 4. Production setup

- [x] **P-01** Create the production Convex deployment; set §3 values; `npx convex deploy`.
- [x] **P-02** Deploy the web app to the production domain with production env.
- [ ] **P-03** EAS production build profile (`EXPO_PUBLIC_CONVEX_URL`, store IDs); internal test track first.
- [ ] **P-04** **No demo data in production:** never run `seed:run` or `seed:demoAccounts` there; seed only the real tenant (Bolinao), Kadao's published ride rates and operations settings (the dispatch area is created automatically).
- [ ] **P-05** Create real staff accounts (admin, dispatcher, LGU viewer, resort owners) with strong unique passwords; staff change them on first sign-in.
  - [ ] Verify a Clerk beta invitation before sending production invites. Convex needs the production `CLERK_SECRET_KEY` and `SITE_URL=https://kadao.app`. Invite a controlled test mailbox as a Tourist and check acceptance in Super Admin Users.
  - Kadao clears invitation email addresses when invitations are accepted, revoked, rejected by Clerk, or expire. Access and audit history is retained. Existing legacy accounts need a trusted Clerk link before receiving a role invite.
- [ ] **P-06** Backups: enable Convex backups and run a restore drill (P1-19 TC-03).
- [ ] **P-07** Monitoring: error alerts (C-11) and an on-call contact for SEV1 (see [incident response](../security/incident-response.md)).
- [ ] **P-08** Store listings: icon, screenshots, description, privacy policy URL, data-safety form (Play) — all need the domain and legal pages.

## 5. Legal, business and agreements

| # | Item | Links | Status |
| --- | --- | --- | --- |
| L-01 | Business registration (DTI or SEC), BIR registration, official receipts | Needed by payment providers (C-08) | ☐ |
| L-02 | ~~TODA agreement~~: not needed since the private-charter pivot (2026-12-07); drivers contract with Kadao | B-02, Q1, Q2, Q4 | n/a |
| L-03 | LGU pilot memorandum. ~~TODA fare table~~: rides use Kadao's Ride Rates card (2026-12-07) | B-03, Q3, Q6, Q11 | ☐ |
| L-04 | Privacy notice, tourist terms, driver terms reviewed by a lawyer. 2026-12-16: terms, privacy and cookies pages rewritten to match how Kadao works (free listings, QR payments, boats and weather, reviews, badges, complaints). Ask the lawyer about: use by people under 18 with a parent's permission, the liability section, data kept outside the Philippines | B-04, Q9, Q10 | ☐ |
| L-05 | Data Privacy Act: NPC registration if required, Data Protection Officer, consent wording | Q10 | ☐ |
| L-06 | E-money question: refunds as credit, credit expiry | Q9 | ☐ |
| L-07 | Passenger accident insurance: check each driver's vehicle papers cover passengers, or buy a group policy | B-07, Q7 | ☐ |
| L-08 | Pilot terminal, 3 spots, 2–3 resorts, verified emergency numbers | B-06, Q12 | ☐ |
| L-10 | Driver contract: weekly pay (Mon–Sun, paid the Monday after, Q14), the payout account, conduct, cancellations and suspension | P1-16, R-05 | ☐ |
| L-11 | BIR: official receipts or invoices for Kadao's fees (the fare is the driver's income) | L-01 | ☐ |
| L-09 | KBITSolutions company details on the legal and About pages: registered name and number (DTI/SEC), address, TIN, contact email and phone | L-01, L-04 | ☐ backlog (owner adds later) |

## 6. Security backlog (code)

| # | Item | Why | When |
| --- | --- | --- | --- |
| SEC-01 | Bot check (Cloudflare Turnstile) on public forms and sign-ins | ◐ 2026-12-16: built and off. It guards Request access, listing inquiries, "Notify me" and every sign-in, sign-up and password reset that Kadao runs itself (website and phone); Clerk has its own bot protection for email and Google accounts. The widget exists (Managed) and the secret key is in production. **Left:** once people have app 1.2.0, set `TURNSTILE_SITE_KEY` to `0x4AAAAAAGyAiRXy-hJjy7bk` (public) in production; that turns the check on. In older builds (1.1.0, test APK 15) username sign-in and the forms then stop working | Before public launch |
| SEC-02 | Clean up unconfirmed sign-ups (empty `users` rows) | Harmless clutter. Convex Auth has no safe delete for the password component yet, so deleting rows ourselves could leave its data behind. | When the library supports it |
| SEC-03 | Two-factor sign-in (TOTP) for admin, accountant and dispatcher | Required by [security](../security/security.md); Convex Auth has a TOTP component | Phase 1 |
| SEC-04 | ✅ Admin: create staff accounts and reset passwords | 2026-12-11: Admin → Users → Reset password, for accounts with a username. The new password is shown once, every session ends, and it is logged | Done |
| SEC-05 | Remove the demo password and demo accounts from production | Shared password `Bolinao-Demo-2026` is public in the repo. Production web and Android release builds already leave it out (checked); the accounts themselves must never be created in production | Production setup (P-04) |
| SEC-06 | Real payments: verify the provider's webhook signature; remove `simulateFailure` and the mock `DEMO-…` references | Today payment is a demo mock | With C-08 |
| SEC-07 | External penetration test; fix high and critical findings | P1-19 | Before launch. An internal review was done 2026-12-10 ([report](../test-reports/2026-12-10-review.md)); it does not replace an outside test |
| SEC-08 | `https://` app links instead of the `kadao://` scheme | A custom scheme can be claimed by another app. Today that is harmless (a link needs the secret kept by the phone that started), but https links are cleaner and open the app directly | With D-06 |
| SEC-09 | Phone-number sign-in (SMS code) for tourists and drivers | Planned sign-in for the pilot | With C-09 |
| SEC-10 | ✅ Report photos are bound to the reporter and deleted if the report fails | Photos go through `safety.submitReport`, not an open upload link | Done |
| SEC-11 | LGU pilot metrics beyond 5,000 rows per status | The bookings-per-day chart reads by date and is exact; the completion and acceptance percentages read the newest 5,000 rows. Fine for the pilot; use an aggregate (e.g. `@convex-dev/aggregate`) for a whole season | When a tenant passes ~5,000 trips |
| SEC-12 | Rate limits on username sign-ups and SOS | Uploads are limited per person (done). Anyone can still create username accounts (no profile, so no access), and a signed-in person can press SOS twice a minute, which alerts the admins each time | Before public launch |
| SEC-13 | Shared demo password on the public demo | Code fixed 2026-12-06: only the super admin can reset demo data, and admin, super admin, LGU and accountant demo logins use `DEMO_STAFF_PASSWORD` on a hosted demo. **Still to do on the live deployment:** set `DEMO_STAFF_PASSWORD`, then change the existing admin, superadmin and lgu passwords (they still accept the shared one) | Before sharing the demo URL publicly |
| SEC-14 | Two-factor sign-in is not enforced for staff | The website supports it through Clerk; staff username accounts have none. Same as SEC-03, repeated here because the 2026-12-10 review rates it the largest remaining risk: one stolen admin password can confirm payments and see personal data | Before real money |
| SEC-15 | Phone numbers are not verified | SMS goes to whatever number a person typed, so a wrong number gets someone else's ride notices. Verify by code when SMS is on (with SEC-09) | With C-09 |
| SEC-16 | 7 moderate `npm audit` findings | In Expo build tools and in the CSS parser of the icon/SVG library, which only reads Kadao's own icons; a forced fix would downgrade Expo. Update with the next Expo release | Next dependency refresh |
| SEC-17 | Separate ride pickup and drop-off QR codes | The 2026-12-22 Android and web test confirmed that the same passenger QR works at both stages. A saved pickup image can therefore confirm drop-off without a fresh passenger interaction. Issue a separate drop-off QR after pickup and reject the pickup QR at trip end. Test offline sync, retries, older app versions, assisted rides and the audited passenger-left exception. | Deferred security improvement |

## 7. Demo shortcuts to replace before launch

- [ ] QR payments confirmed by hand → payment gateway (C-08). The mock payment already refuses to run in production.
- [ ] Demo buttons: mobile shows them only in development builds; web only with `NEXT_PUBLIC_DEMO_LOGINS=true`.
- [ ] Resend test sender → verified domain sender (D-03, D-04).
- [ ] Seed data → real tenant data (P-04).
- [ ] Provisional store IDs `ph.kadao.app` → final (D-07).
- [ ] Sign-in rate limit: 5 quick attempts per account, then 1 per minute. Fine for real users; during demos avoid signing the same account in and out repeatedly.

## 8. Launch day

- [ ] Full dry run: 10 bookings end to end, including 1 assisted, 1 cancel, 1 SOS test (P1-19 TC-02).
- [ ] Drivers, dispatchers and resorts trained; printed one-page guides (drivers go online from the app; no terminal QR).
- [ ] Support channel staffed during pilot hours.

## 9. Phone app: checks on a real phone

On 2026-12-10 the app's screens were run in a browser at phone size against staging, as a tourist, driver and guide, including booking, paying, the driver's offer and accepting it. That found and fixed several wording errors ([report](../test-reports/2026-12-10-review.md)). It cannot test GPS, push, sound, permissions or battery, so nothing below is ticked yet.

| # | What to check on a real Android phone | From |
| --- | --- | --- |
| M-01 | Install a build after the dependency refresh (npm 11.6.1 lockfile, `ws` and `cross-spawn` overrides) and open the tourist, driver and guide screens | [PR #40](https://github.com/Crcs1225/Kadao/pull/40) |
| M-02 | Trip GPS: the screen stays awake while sharing (`expo-keep-awake`), "Open the pickup/destination in Maps" opens Google Maps, "location updated X min ago" counts up | [PR #38](https://github.com/Crcs1225/Kadao/pull/38) |
| M-03 | Cancel a paid ride: the "Refund to my GCash / Kadao credit" chip, and the refund message | [PR #38](https://github.com/Crcs1225/Kadao/pull/38) |
| M-04 | Profile: "Delete account" (blockers, typing DELETE, signed out after) and "Download my data" (share sheet) | [PR #36](https://github.com/Crcs1225/Kadao/pull/36), [PR #37](https://github.com/Crcs1225/Kadao/pull/37) |
| M-05 | A bad `kadao://` link shows "Page not found"; restaurant checkout shows the demo-payment note | [PR #37](https://github.com/Crcs1225/Kadao/pull/37) |
| M-06 | Permission prompts show the new location and photo texts | [PR #36](https://github.com/Crcs1225/Kadao/pull/36) |
| M-07 | Background driver location during a trip, with the screen off and Maps open (Google Play needs a declaration and a short video) | Decided 2026-12-08 |
| M-08 | A driver offer with the app closed: the alert arrives, rings and opens the offer | P1-07 |
| M-09 | The chosen language stays after closing the app; long Filipino texts fit a small screen | #95, #98 |
| M-10 | Guide home: answer a request, mark a tour done, open and close days, SOS | #93 |

## 10. Pilot readiness backlog (agreed 2026-12-10)

What Kadao still needs besides the payment gateway (C-08). Code items are built in this order, each as a pull request into `sandbox`; owner items run in parallel and take the longest.

**Before the first real ride**

| # | Item | Who | Status |
| --- | --- | --- | --- |
| R-01 | Production setup: publish the initial fees, the operations settings (with an approval reference) and the Ride Rates card, so `/healthz` is ready | Owner (Super Admin) | ☐ **blocks all bookings.** Also add the GCash/Maya QR (Admin → QR Payments) and check Platform Health: "Private file links" must be ready |
| R-02 | Android production build (EAS), store ID `ph.kadao.app` (D-07), Play Store listing, screenshots, privacy policy URL | Code + owner (C-05, C-06) | ◐ 2026-12-15: the app now meets the store rules found in a check (location explanation, blocking in chat, account deletion for every role and at `/delete-account`, fewer permissions). Store texts, forms and the owner's steps: [play-store.md](play-store.md). The build waits for the owner to say "release the app" |
| R-03 | SMS fallback for trip notices when push does not arrive (driver offer, driver on the way, trip cancelled) | Code (C-09) | ◐ 2026-12-10: built; ride and tour notices to people without the app go by SMS once `SEMAPHORE_API_KEY` is set (owner: Semaphore account, C-09). 2026-12-16: an SOS also texts every admin with a mobile number on their account, with or without the app |
| R-04 | Daily backups of production data and alerts on error spikes, failed payments and downtime | Code (C-11) | ◐ 2026-12-10: alerts built. Every 10 minutes the admins are told once about a booked ride with no driver an hour before pickup, a QR payment waiting 30 min, an SOS not acknowledged in 5 min, and a serious report open over a day. A check every 6 hours watches the live site. **Owner:** turn on daily Convex backups for production and test one restore on a copy |
| R-05 | Legal: terms, privacy policy, NPC registration, driver contract, business and BIR registration, insurance (§5: L-01, L-04, L-05, L-07, L-10, L-11) | Owner with a lawyer and accountant | ☐ |
| R-06 | "Report a problem" after a trip (driver didn't come, overcharged, lost item), landing in the admin's Disputes | Code | ✅ 2026-12-10: new categories, admin alerts and replies; a driver who never came can be reported after cancelling |
| R-07 | Driver documents: license, OR/CR and photo with expiry dates, a reminder before expiry, and no offers once expired | Code | ✅ 2026-12-10: expiry dates, reminders at 30/7/1 days, no offers for a ride after the papers lapse. Uploading photos of the papers is not built |
| R-08 | Support: someone answers support@kadao.app (C-12) every day during the pilot | Owner | ☐ |
| R-09 | Training: one-page guides for drivers (go online, accept, trip code, end trip, payday) and a daily checklist for admins | Code (docs) + owner (sessions) | ☐ |
| R-16 | **Phone sign-in with the website's accounts** (email and password, Google on Android, new account, forgotten password, change password). Kadao usernames for drivers and staff work as before, also when Clerk is down | Code + owner | ◐ built 2026-12-10 and tested in a browser against staging with a Clerk test account (sign-up, sign-in, new-device code, reset, change password, deletion; Google up to Google's own page). Left: one sign-up, sign-in, Google sign-in and restart with a real account on an Android phone; then in Clerk **production** turn on the Native API, register `ph.kadao.app` and allow `kadao://sso-callback`; set `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` in the EAS environments. Test app: GitHub → Actions → Android test app. iPhone needs Sign in with Apple first |
| R-17 | Trips and SOS that keep working without signal: save the trip on both phones, queue start, end and SOS, send them when signal returns ([offline design](../architecture/offline.md)) | Code | ◐ built 2026-12-11 and tested in a browser with the connection cut (also restarts and expired sign-ins). Left: a trip at a real no-signal spot in Bolinao (TC-P1-09-04) |
| R-18 | Missing in the phone app, on the web already: "passenger did not show" (driver), and asking for and agreeing to waiting, overtime and extra km | Code | ✅ 2026-12-10: built for driver and passenger, in English and Filipino. Confirmed extras are now in the cash shown at the end of the trip |
| R-20 | Local emergency numbers (MDRRMO, PNP, health unit) | Code + owner (L-08) | ◐ 2026-12-11: form built (Admin → Settings), and the phone keeps the numbers for when there is no signal. **Owner:** call each number, then enter it; production still lists only 911 |
| R-23 | Alerts outside the website: email for owners, staff and people without the app; an Updates page for admins and guides (admins had none) | Code + owner | ◐ built 2026-12-11. **Owner:** each admin and username account adds an email in Updates. Resend's free plan sends 100 emails a day: watch it, or pay, before the pilot grows |
| R-24 | A guide, resort or restaurant can cancel after accepting, with a reason and a full refund | Code | ✅ 2026-12-11 |
| R-25 | Stay and guide requests nobody answers close after a day | Code | ✅ 2026-12-11 |
| R-22 | **Free, open maps on the phone and the website** (owner, 2026-12-10): MapLibre with OpenStreetMap data from OpenFreeMap. No Google account or key. The map source is a setting (`MAP_STYLE_URL`) | Code | ◐ built. Left: see the map and a moving driver on an Android phone. OpenFreeMap does not promise to be always up: if it is down the pins still move. Places missing around Bolinao can be added at openstreetmap.org |

**In the first month**

| # | Item | Roadmap | Status |
| --- | --- | --- | --- |
| R-10 | Tourist credit cash-out in the phone app (web already has it) | P1-15 | ✅ already in the app (Wallet screen) |
| R-11 | Guide screens and SOS on guided tours in the phone app | P2-01, P2-02 | ✅ 2026-12-10: guide home (requests, upcoming tours, open days, earnings) and SOS; profile, rates and certificate stay on the web |
| R-12 | Filipino translation, the driver app first | P2-09 | ◐ 2026-12-10: the driver screens and the whole tourist booking path. Still English: error messages, notifications, guide, resort, restaurant, tour and wallet screens, the website. A fluent reader should check the texts |
| R-13 | `https://` app links for sign-in and shared bookings | D-06, SEC-08 | ☐ |
| R-14 | Weekly pilot report: rides, cancellations, ratings, driver earnings, complaints | P1-18 | ✅ 2026-12-10: Admin → Weekly Report (Gate 1 measures, trips, driver earnings, reports, SOS; CSV and print) |
| R-15 | Security review before money and personal data grow | P1-19, SEC-07 | ◐ 2026-12-10: internal review done and its findings fixed ([report](../test-reports/2026-12-10-review.md)). Open: SEC-07, SEC-14 |
| R-21 | Full audit of business rules, money and general screens, with a reusable skill for the next one | P1-19 | ✅ 2026-12-10 ([report](../test-reports/2026-12-10-audit.md)), latest 2026-12-24 ([report](../test-reports/2026-12-24-audit.md)). Repeat before each release that touches money or dispatch: `/kadao-audit` |
| R-26 | Reminders before a stay, guided tour or food order (rides have one) | — | ☐ |
| R-27 | Change the date of a booking without cancelling it | — | ☐ |
| R-28 | Restaurant reviews; "Report a problem" for stays and guided tours | P2-02 | ☐ |
| R-29 | Upload photos of tourist spots and tours (today they are built into the phone app) | — | ☐ |
| R-19 | A live trip link a tourist can send to family, which stops when the trip ends | P1-14 | ☐ |

**Later:** iPhone App Store (C-07), vehicle rentals (open sign-up for drivers, guides, resorts and restaurants: built 2026-12-10), more towns, the accountant console page, restaurant console styling.

**Done:** weekly driver pay with payout accounts (P1-16, 2026-12-09); TODA fare tables removed after the private-charter pivot (2026-12-09).
