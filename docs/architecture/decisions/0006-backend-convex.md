# 0006. Backend on Convex

Date: 2026-11-28 · Status: **Accepted** · Supersedes [0003](0003-backend-supabase.md) and [0005](0005-server-authoritative-dispatch.md)

## Context
We need transactional writes for bookings, offers and the ledger; live updates for the queue and offers; exact offer timeouts (30 s); file storage for documents and report photos; webhooks for payments; and almost no ops, built fast with AI assistance.

## Decision
Use **Convex** (`packages/backend/convex`) as the only backend.

| Need | Convex feature |
| --- | --- |
| Data + integrity | Document DB with schema validators; every mutation is a serializable transaction |
| Live queue / offers / booking status | Reactive queries (`useQuery`) on mobile and web |
| 30 s offer timeout | `ctx.scheduler.runAfter(window, internal.offers.expire, { offerId })` in the same transaction that creates the offer — **no worker service** |
| Daily skip reset, document-expiry reminders | `crons.ts` |
| Payment webhooks | HTTP actions in `convex/http.ts` |
| Documents, report photos | Convex file storage, signed URLs |
| Auth | Convex Auth (`@convex-dev/auth`) — demo accounts first, phone OTP in Phase 1 |
| Rate limits (OTP, refunds) | `@convex-dev/rate-limiter` component |

Domain rules stay in `packages/core` and are imported by Convex functions, so the backend remains replaceable.

## Authorization model (replaces RLS)
Convex has no row-level security. Instead:
- **No raw table access from clients.** Clients call only our query/mutation functions.
- Every public function derives the caller from `ctx.auth` (never from an argument), loads the profile, and checks **tenant + role** with `can()` from `packages/core/roles.ts` via shared helpers (`requireRole`, `requireTenant` in `convex/lib/auth.ts`).
- Internal functions (`internalMutation`, scheduler targets, crons) are not callable from clients.
- Tests with `convex-test` cover allow **and** deny for every public function.

## Consequences
- One fewer service (no `apps/worker`), simpler deploys: `npx convex deploy`.
- Offline is not built in: the mobile sync queue (see [offline.md](../offline.md)) calls idempotent mutations keyed by `clientEventId`.
- Region and data residency: check available Convex regions; measure offer latency from Bolinao on 3G (target p95 < 3 s). Confirm privacy obligations with counsel (Q10).
- Local development needs no account: `CONVEX_AGENT_MODE=anonymous npx convex dev` runs a local backend.
