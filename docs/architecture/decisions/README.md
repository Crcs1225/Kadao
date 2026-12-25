# Architecture decision records

One file per decision: `NNNN-short-title.md`. Never edit an accepted ADR's decision; supersede it with a new one.

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-monorepo-npm-turborepo.md) | Monorepo with npm workspaces + Turborepo | Accepted |
| [0002](0002-one-mobile-one-web-app.md) | One mobile app and one web app, role-gated | Accepted |
| [0003](0003-backend-supabase.md) | Backend on Supabase (Postgres + RLS) | Superseded by 0006 |
| [0004](0004-pure-domain-core.md) | Domain rules in a pure `packages/core` | Accepted |
| [0005](0005-server-authoritative-dispatch.md) | Server-authoritative dispatch with a worker | Superseded by 0006 |
| [0006](0006-backend-convex.md) | Backend on Convex (scheduler, reactive queries, function-level authz) | Accepted |
| [0007](0007-deep-modules.md) | Deep modules | Accepted |
| [0008](0008-shared-helpers-and-town.md) | Shared helpers and one town check | Accepted |
| [0009](0009-payables-and-reliability.md) | One table of payments, one reliability module, admin split by area | Accepted |
| [0010](0010-one-answer-per-rule.md) | One answer per rule: listings, food orders, admin search, the driver's day | Accepted |

## Template

```md
# NNNN. Title

Date: YYYY-MM-DD · Status: Proposed | Accepted | Superseded by NNNN

## Context
What forces are at play.

## Decision
What we will do.

## Consequences
What becomes easier, harder, and what we must watch.
```
