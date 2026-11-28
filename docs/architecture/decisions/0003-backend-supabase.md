# 0003. Backend on Supabase (Postgres + RLS)

Date: 2026-11-28 · Status: **Superseded by [0006](0006-backend-convex.md)**

## Context
We need: relational data with strong integrity (bookings, ledger), per-tenant and per-role isolation, phone sign-in, file storage for documents and report photos, realtime updates for offers and the queue, and minimal ops for a small team.

## Options
| Option | For | Against |
| --- | --- | --- |
| **Supabase** | Postgres + RLS fits tenancy; Auth with phone OTP; Storage; Realtime; generous free tier; SQL migrations in repo | Vendor coupling for Auth/Realtime; Edge Functions runtime limits |
| Firebase | Great offline SDKs, push | Document DB is a poor fit for ledger/joins; rules language harder to audit |
| Custom Node API + managed Postgres | Full control | More to build and run: auth, realtime, storage, deploys |

## Decision (proposed)
Supabase for Postgres, Auth, Storage, Realtime. A small Node worker (`apps/worker`) for timers and jobs. Keep business rules in `packages/core` so the backend stays swappable.

## Consequences
- RLS policies become security-critical code: reviewed and tested like application code.
- Region: choose the closest region to the Philippines (Singapore) for latency.
- Must confirm data residency/privacy obligations with counsel (Q10).
