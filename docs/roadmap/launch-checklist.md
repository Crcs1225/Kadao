# Launch checklist and backlog

Owner: @Marc · Last reviewed: 2026-12-06

Everything needed before Kadao goes to production: accounts, credentials, domain, settings, legal and the remaining code work. Tick items as they are done. Prices are approximate; check the provider before paying.

Related: [phase-0 blockers B-01..B-07](phase-0-demo-mvp.md), [open questions Q1..Q17](../product/open-questions.md), [P1-19 launch readiness](phase-1-pilot-mvp.md), [security](../security/security.md).

## 0. Order of work

1. **Decide the domain name and buy it** (§2). Everything else (email, web address, store IDs, privacy policy URL) depends on it.
2. **Create the provider accounts** (§1) and store the keys in a password manager. Never in the repo or chat.
3. **Hosted demo** (week 3, D-13): Convex cloud + web hosting with demo logins on, for presenting to TODA and LGU. Steps: [docs/demo/deploy.md](../demo/deploy.md). Use a **separate Convex project** for production later; the demo one has demo accounts and DEMO_MODE.
4. **Legal and agreements** in parallel (§5): TODA, LGU, privacy, business registration. These take the longest.
5. **Payments and SMS** (§1) once the business is registered; providers require it.
6. **Production setup** (§3, §4), then the security items (§6) and the launch dry run (§8).

## 1. Accounts and credentials

| # | Account | Needed for | Cost (approx.) | Credential to store | Status |
| --- | --- | --- | --- | --- | --- |
| C-01 | Domain registrar (Cloudflare) | `kadao.app` | Registrar renewal | Registrar login + 2FA | Done. domain acquired |
| C-02 | **Resend** | Sign-up and password-reset email | Free: 3,000/month, 100/day | `RESEND_API_KEY` (one per deployment) | ◐ key set on the local dev backend; domain not verified |
| C-03 | Convex | Backend development and production deployments | Free tier to start | Login + 2FA; `CONVEX_DEPLOY_KEY` for CI | Done. production deployment and CI configured |
| C-04 | Netlify | Production web hosting and deploy previews | Free tier to start | Login + 2FA | Done. production web hosting configured |
| C-05 | Expo / EAS | Android and iOS builds, signing keys, push | Free tier to start | Login + 2FA; EAS manages the signing keys | ☐ |
| C-06 | Google Play Console | Android app on the Play Store | $25 one-time | Login + 2FA | ☐ |
| C-07 | Apple Developer Program | iOS app (optional for the pilot) | $99/yr | Login + 2FA | ☐ |
| C-08 | Payment gateway (candidate: GanapPay; PayMongo or Xendit as fallback). Last step before the demo (Q18) | Booking-fee payment by GCash / Maya (Q8, B-05) | Per-transaction fee; needs a registered business | Secret key + webhook signing secret | ☐ |
| C-09 | SMS provider (Semaphore) | Phone sign-in codes and alerts (Phase 1) | ~₱0.50 per SMS; sender name registration | API key; approved sender name | ☐ |
| C-10 | Push notifications (Expo push → FCM / APNs) | Driver offer alerts when the app is closed | Free | FCM key (Android), APNs key (iOS) via EAS | ☐ |
| C-11 | Error monitoring (e.g. Sentry), optional | Crash and error alerts | Free tier | DSN | Deferred. Optional after launch. |
| C-12 | Support inbox and phone | `support@`, `hello@`; support during pilot hours | Email hosting via domain provider | — | ☐ |
| C-13 | GitHub | Code hosting and CI | Free for the current private repo | Repo secrets for CI | Done. PR checks and production workflow in use |

## 2. Domain and DNS

- [x] **D-01** Acquire `kadao.app`. Registrar 2FA remains to be confirmed.
- [ ] **D-02** Web: point the domain (e.g. `kadao.ph` or `app.kadao.ph`) at the web host. HTTPS is required.
- [ ] **D-03** Resend: add the domain, then copy its SPF and DKIM records to DNS; add a DMARC record. Wait for "Verified".
- [ ] **D-04** Sender address, e.g. `Kadao <hello@kadao.ph>`. Set it as `AUTH_EMAIL_FROM` (§3).
- [ ] **D-05** Mailboxes for `support@` and `hello@` (replies to sign-up emails land there).
- [ ] **D-06** App links: host `/.well-known/assetlinks.json` (Android) and `apple-app-site-association` (iOS) so email links open the app directly over `https://` instead of the `kadao://` hand-off page (see SEC-08).
- [ ] **D-07** Store IDs: change `ph.kadao.app` in `apps/mobile/app.json` to match the domain (e.g. `com.kadao.app` for `kadao.com`). **Must be final before the first store upload; it cannot change afterwards.**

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
| `SEMAPHORE_API_KEY` | Convex env | — | — | when SMS ships (C-09) |

Set Convex values with `npx convex env set NAME value --prod` (or the demo deployment). Never commit them; `.env.local` files are git-ignored.

## 4. Production setup

- [x] **P-01** Set up the production Convex deployment and GitHub deployment workflow.
- [x] **P-02** Set up production web hosting on Netlify for `kadao.app`. Launch verification remains in the [public-site checklist](public-site-launch-checklist.md).
- [ ] **P-03** EAS production build profile (`EXPO_PUBLIC_CONVEX_URL`, store IDs); internal test track first.
- [ ] **P-04** **No demo data in production:** never run `seed:run` or `seed:demoAccounts` there; seed only the real tenant (Bolinao), real fare table version with its LGU approval ref, terminals and QR codes.
- [ ] **P-05** Create real staff accounts (admin, TODA dispatcher, LGU viewer, resort owners) with strong unique passwords; staff change them on first sign-in.
  - [ ] Verify a Clerk beta invitation before sending production invites. Convex needs the production `CLERK_SECRET_KEY` and `SITE_URL=https://kadao.app`. Invite a controlled test mailbox as a Tourist, accept it, and confirm the invitation status in Super Admin Users.
- [ ] **P-06** Backups: enable Convex backups and run a restore drill (P1-19 TC-03).
- [x] **P-07** Add the Super Admin Platform Health page for setup and backend readiness checks ([PR #39](https://github.com/Crcs1225/Kadao/pull/39)).
  - [ ] Verify `/admin/health` while signed in as a Super Admin on production and confirm the pilot on-call contact (see [incident response](../security/incident-response.md)).
  - Sentry is deferred as optional (C-11).
- [ ] **Payment sandbox verification (C-08, SEC-06).** Add a GitHub CI test covering booking, checkout, provider payment confirmation, and provider refund confirmation once the gateway sandbox is connected. Demo checkout and cancellation already have backend test coverage.
- [ ] **P-08** Store listings: icon, screenshots, description, privacy policy URL, data-safety form (Play) — all need the domain and legal pages.

## 5. Legal, business and agreements

| # | Item | Links | Status |
| --- | --- | --- | --- |
| L-01 | Business registration (DTI or SEC), BIR registration, official receipts | Needed by payment providers (C-08) | ☐ |
| L-02 | TODA agreement: joining, queue rules, booking fee and split | B-02, Q1, Q2, Q4 | ☐ |
| L-03 | TODA fare table and LGU approval / pilot memorandum | B-03, Q3, Q6, Q11 | ☐ |
| L-04 | Privacy notice, tourist terms, driver terms reviewed by a lawyer | B-04, Q9, Q10 | ☐ |
| L-05 | Data Privacy Act: NPC registration if required, Data Protection Officer, consent wording | Q10 | ☐ |
| L-06 | E-money question: refunds as credit, credit expiry | Q9 | ☐ |
| L-07 | Passenger accident insurance | B-07, Q7 | ☐ |
| L-08 | Pilot terminal, 3 spots, 2–3 resorts, verified emergency numbers | B-06, Q12 | ☐ |
| L-09 | KBITSolutions company details on the legal and About pages: registered name and number (DTI/SEC), address, TIN, contact email and phone | L-01, L-04 | ☐ backlog (owner adds later) |

## 6. Security backlog (code)

| # | Item | Why | When |
| --- | --- | --- | --- |
| SEC-01 | Bot protection on sign-up and forgot password (e.g. Cloudflare Turnstile) | The auth library's API responses reveal whether an email has an account (`EMAIL_TAKEN`, `USER_NOT_FOUND`, `EMAIL_NOT_FOUND`); the screens hide it and attempts are rate-limited, but a script can still probe. Cannot be changed in our code; revisit when Convex Auth adds an option. | Before public launch |
| SEC-02 | Clean up unconfirmed sign-ups (empty `users` rows) | Harmless clutter. Convex Auth has no safe delete for the password component yet, so deleting rows ourselves could leave its data behind. | When the library supports it |
| SEC-03 | Two-factor sign-in (TOTP) for admin, accountant and dispatcher | Required by [security](../security/security.md); Convex Auth has a TOTP component | Phase 1 |
| SEC-04 | Admin: create staff accounts and reset staff passwords | Staff (username) accounts have no self-service reset | Week 3 (D-10) |
| SEC-05 | Remove the demo password and demo accounts from production | Shared password `Bolinao-Demo-2026` is public in the repo. Production web and Android release builds already leave it out (checked); the accounts themselves must never be created in production | Production setup (P-04) |
| SEC-06 | Real payments: verify the provider's webhook signature; remove `simulateFailure` and the mock `DEMO-…` references | Today payment is a demo mock | With C-08 |
| SEC-07 | External penetration test; fix high and critical findings | P1-19 | Before launch |
| SEC-08 | `https://` app links instead of the `kadao://` scheme | A custom scheme can be claimed by another app. Today that is harmless (a link needs the secret kept by the phone that started), but https links are cleaner and open the app directly | With D-06 |
| SEC-09 | Phone-number sign-in (SMS code) for tourists and drivers | Planned sign-in for the pilot | With C-09 |
| SEC-10 | Report photos: bind an upload to the reporter, and delete uploads whose report was never sent | Convex upload URLs are not tied to a user, so a report could reference another upload's ID (IDs are unguessable, so low risk), and a photo whose report failed stays in storage | Before public launch |
| SEC-11 | LGU pilot metrics beyond 5,000 rows per status | The bookings-per-day chart reads by date and is exact; the completion and acceptance percentages read the newest 5,000 rows. Fine for the pilot; use an aggregate (e.g. `@convex-dev/aggregate`) for a whole season | When a tenant passes ~5,000 trips |
| SEC-12 | Rate limits on uploads and username sign-ups | Any tourist can request unlimited report-photo upload URLs, and anyone can create username accounts (they get no profile, so no access, but they use storage). Add per-account limits (e.g. `@convex-dev/rate-limiter`) | Before public launch |
| SEC-13 | Shared demo password on the public demo | Every demo login, including `admin` (which can reset all data), uses the same password. Fine for a private demo; rotate or remove demo logins before sharing the URL widely | Before sharing the demo URL publicly |

## 7. Demo shortcuts to replace before launch

- [ ] Mock GCash / Maya payment → real aggregator (C-08).
- [ ] Drivers type the terminal code → scan the terminal QR code.
- [ ] Demo buttons: mobile shows them only in development builds; web only with `NEXT_PUBLIC_DEMO_LOGINS=true`.
- [ ] Resend test sender → verified domain sender (D-03, D-04).
- [ ] Seed data → real tenant data (P-04).
- [ ] Provisional store IDs `ph.kadao.app` → final (D-07).
- [ ] Sign-in rate limit: 5 quick attempts per account, then 1 per minute. Fine for real users; during demos avoid signing the same account in and out repeatedly.

## 8. Launch day

- [ ] Full dry run: 10 bookings end to end, including 1 assisted, 1 cancel, 1 SOS test (P1-19 TC-02).
- [ ] Drivers, dispatchers and resorts trained; printed one-page guides and the terminal QR at the terminal.
- [ ] Support channel staffed during pilot hours.
