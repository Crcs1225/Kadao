# Kadao — local travel app (first tenant: Bolinao)

Monorepo for the Bolinao booking platform: TODA tricycle rides, tours, guides and resorts.
Multi-tenant from day one: each municipality is a tenant, Bolinao is the first.

## Layout

```
apps/
  mobile/   Expo (SDK 58) + Expo Router — ONE app for tourist, driver and guide roles
  web/      Next.js 16 — ONE web app for resort, TODA dispatcher, admin, LGU viewer, accountant
packages/
  backend/  Convex backend: schema, queries/mutations, scheduler, seed (packages/backend/convex)
  core/     Shared domain logic (pure TS, tested): roles, tenant config, pricing,
            rotation queue, resort verification tiers, credit ledger, feature flags
  tsconfig/ Shared TypeScript base config
```

| Surface | App | Route |
| --- | --- | --- |
| Tourist | mobile | `/tourist` |
| Driver | mobile | `/driver` |
| Guide (behind `PILOT_FLAGS.guides`) | mobile | `/guide` |
| Resort dashboard | web | `/resort` |
| Restaurant dashboard | web | `/restaurant` |
| TODA dispatcher | web | `/dispatcher` |
| Admin | web | `/admin` |
| Super admin (admin + data console) | web | `/admin`, `/admin/data` |
| LGU viewer (read-only) | web | `/lgu` |
| Accountant | web | `/accountant` |

Until auth exists, the mobile app opens on a role picker and the web app on a console index.
Later the signed-in user's role decides which section they see.

## Getting started

Requires Node 22+ and npm (npm workspaces + Turborepo).

```sh
npm install
npm run dev:web       # http://localhost:3000
npm run dev:backend   # Convex local backend (no account needed: set CONVEX_AGENT_MODE=anonymous)
npm run dev:mobile    # Expo dev server; scan with Expo Go or press a / i / w
npm test              # core domain tests
npm run typecheck
npm run lint
```

Add a dependency to one workspace with `npm install <pkg> -w @kadao/web`.
For mobile, use `npx expo install <pkg>` from `apps/mobile` so versions match the Expo SDK.

## Domain rules encoded in `@kadao/core`

- Money is integer centavos. Total = TODA fare (cash to driver) + flat booking fee (online).
- Fare tables are versioned; only LGU-approved versions are ever "in force".
- Dispatch is by rotation, not proximity. A decline keeps the driver's place while free skips remain.
  Rides, tours and advance bookings have separate rotations.
- Resorts: `verified` (valid permit) can be booked online; `pending` and `unverified` are inquiry only.
- Wallet credit is an append-only ledger. No top-ups; only fees and deposits become credit.
- Pilot values (₱10 fee, ₱5 driver share, 30s window, 30% deposit, 5 pm cutoff) are examples
  pending TODA agreement and LGU approval — see `BOLINAO_PILOT`.

## Run the demo locally

```sh
# 1. Backend (local Convex, no account needed)
cd packages/backend
CONVEX_AGENT_MODE=anonymous npx convex dev      # keep running
npx convex run seed:run                          # once: Bolinao demo data
npx convex run seed:adminExamples                # optional: local dashboard incidents, bookings and queue activity
npx convex run seed:demoAccounts                 # once: logins for every seeded profile

# 2. Mobile app (another terminal)
cd apps/mobile
cp .env.example .env.local                       # on a phone: use your PC's LAN IP
npx expo start                                   # press w for web, or scan with Expo Go

# 3. Web consoles (dispatcher, admin, LGU, resort)
cd apps/web
cp .env.example .env.local
npm run dev                                      # http://localhost:3000
```

Demo accounts (password `Bolinao-Demo-2026`): `tourist`, `driver01`…`driver15`, `dispatcher`, `admin`, `lgu`, `resort` (Patar Seaside Cottages), `resort2`…`resort4` (the other resorts).
On the mobile and web sign-in screens, tap a demo account chip. Drivers check in with the terminal code `BLN-T1`. Reset data with `npx convex run seed:run '{"force":true}'`. Test staging end to end with `npm run test:staging` (see `docs/guidelines/testing.md`).

### Email sign-up and password reset (Resend)

Tourists create and verify their email accounts in the mobile app, then can sign in with the same email and password on mobile or web. Resend sends verification and password reset links. Demo and staff accounts sign in with a username. On the web, sign-in routes each account to its role's dashboard, or returns a tourist to the guide profile where they started sign-in.

```sh
cd packages/backend
npx convex env set RESEND_API_KEY re_...                              # from resend.com → API keys
npx convex env set AUTH_EMAIL_FROM "Kadao <hello@kadao.ph>"           # your Kadao domain, verified in Resend
npx convex env set SITE_URL http://localhost:3000                     # the web app; the links land there
```

- Without `AUTH_EMAIL_FROM`, mail goes from Resend's test sender, which only delivers to your own Resend account's address.
- Without `RESEND_API_KEY`, nothing is delivered (sign-up still starts, but the link never arrives).
- The links open a page on the web app (`/validate-email`, `/reset-password`) that hands the code to the app (`kadao://…`). A link only works on the phone that asked for it. Deep links need a development or release build; Expo Go uses its own `exp://` scheme.

## Docs

Demo kit: [10-minute demo script](docs/demo/script.md) · [hosted demo deploy steps](docs/demo/deploy.md). Admin console → Demo data → Reset restores the starting state (local, or where `DEMO_MODE=true`).

Before deploying to production, work through [docs/roadmap/launch-checklist.md](docs/roadmap/launch-checklist.md) (domain, accounts, credentials, settings, legal).

Planning, architecture, security, guidelines, playbooks and the phased roadmap with acceptance criteria live in [docs/](docs/README.md).

## Not decided yet

Auth method details, payments provider (GCash / Maya), push notifications, and hosting.
