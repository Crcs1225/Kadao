# Architecture overview

Owner: @Marc · Status: Accepted · Last reviewed: 2026-11-28

## Goals that drive the design

1. **Fairness is enforced by the server.** Rotation, skips and offer timeouts are never decided on a phone.
2. **Multi-tenant from day one.** Every document has a `tenantId`; fares, fees and queue rules are per tenant.
3. **Works with bad signal.** Trips can start and end offline; events sync later.
4. **Auditable money and rules.** Fares are versioned, the credit ledger is append-only, every sensitive change writes an audit entry.
5. **Small team, low ops.** One backend platform (Convex), one mobile build, one web build.

## System context

```
 Tourist / Driver / Guide                Resort / Dispatcher / Admin / LGU / Accountant
   ┌─────────────────┐                        ┌──────────────────┐
   │ apps/mobile     │                        │ apps/web         │
   │ Expo, 1 build   │                        │ Next.js, 1 build │
   └───────┬─────────┘                        └────────┬─────────┘
           │  Convex client: reactive queries (live queue, offers, booking status) + mutations
           ▼                                           ▼
   ┌───────────────────────────────────────────────────────────────┐
   │ Convex  (packages/backend/convex)                             │
   │  schema.ts        documents + indexes, tenantId everywhere    │
   │  queries/mutations  auth + tenant + role checks, @kadao/core  │
   │  scheduler        exact 30 s offer expiry, reminders          │
   │  crons.ts         daily skip reset, document-expiry jobs      │
   │  http.ts          payment webhooks (HTTP actions)             │
   │  file storage     documents, report photos                    │
   │  Convex Auth      demo accounts → phone OTP                   │
   └───────┬───────────────────────────────┬───────────────────────┘
           │                               │
   ┌───────▼──────────────┐      ┌─────────▼──────────┐
   │ Payment aggregator   │      │ SMS / Expo push    │
   │ GCash / Maya (Q8)    │      │                    │
   └──────────────────────┘      └────────────────────┘
```

## Repository layout

| Path | Kind | Responsibility |
| --- | --- | --- |
| `apps/mobile` | Expo Router app | All mobile roles; role decides which route group is reachable |
| `apps/web` | Next.js App Router | All web roles under `(console)` |
| `packages/backend` | Convex | Schema, queries, mutations, scheduler, crons, HTTP actions, seed |
| `packages/core` | Pure TypeScript | Domain rules: pricing, queue, tiers, ledger, roles. **No I/O.** |
| `packages/tsconfig` | Config | Shared TS base |

### Dependency rule

```
apps/*  ──►  packages/backend (generated api types)  ──►  packages/core
   └──────────────────────────────────────────────────►  packages/core
```

`packages/core` depends on nothing. Apps never import each other. Apps import `api` from `@kadao/backend` generated code only.

## Key flows (where logic runs)

| Flow | Client | Convex |
| --- | --- | --- |
| Quote a ride | Shows `rideRates.quote` result | Computes with the ride rate card + fees in force via `@kadao/core` (`quoteCharter`); clients never send amounts |
| Pay booking fee | Opens provider checkout (mock in demo) | HTTP action webhook → internal mutation marks booking `offering`; idempotent by provider reference |
| Offer to driver | Shows countdown from `expiresAt` | Mutation creates offer and `scheduler.runAfter(window, expire)` in one transaction |
| Decline / timeout | Taps Decline | Mutation applies `core/queue.decline`, offers next candidate |
| Assisted accept | Dispatcher clicks "Accept for driver" | Same accept mutation, records `acceptedByDispatcherId` |
| Trip start/end offline | Validates trip code locally, queues event | `trips.syncEvents` mutation, idempotent by `clientEventId` |
| Refund | Accountant marks sent + reference | Ledger `debit_cash_refund` + audit entry in one mutation |

## Environments

| Env | Purpose | How |
| --- | --- | --- |
| `local` | Development, no account needed | `CONVEX_AGENT_MODE=anonymous npx convex dev` in `packages/backend` |
| `dev` (cloud) | Shared demo | Convex dev deployment once the account is linked |
| `production` | Pilot | `npx convex deploy`; access limited, 2FA |

## Cross-cutting

- **Time:** instants as ms since epoch; tenant-local dates as `YYYY-MM-DD`; display in `Asia/Manila`. Queries never read the clock — pass `onDate`/`now` as arguments.
- **Money:** integer centavos everywhere.
- **IDs:** Convex `Id<"table">`; short human trip codes (`BLN-4K7Q`).
- **i18n:** English first; Filipino planned.
- **Observability:** Convex logs and insights, plus the Super Admin Platform Health page. Sentry for mobile and web is an optional follow-up. Never log personal data.

## Decisions

See [decisions/](decisions/). Backend: [ADR 0006](decisions/0006-backend-convex.md).
