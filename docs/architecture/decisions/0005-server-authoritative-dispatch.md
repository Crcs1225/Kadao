# 0005. Server-authoritative dispatch with a worker

Date: 2026-11-28 · Status: **Superseded by [0006](0006-backend-convex.md)** (rules still apply; Convex scheduler replaces the worker)

## Context
Queue fairness is the main TODA concern. If phones decide timeouts or order, a modified app or a slow phone could cheat or be cheated.

## Decision (proposed)
- The server owns queue order, offer creation and `expires_at`.
- A long-running worker (`apps/worker`) polls every ~2 s for expired offers and advances the rotation inside a transaction, using `packages/core/queue`.
- Accepts are a transactional RPC that rejects late responses.
- Realtime pushes offers to the driver and the dispatcher view; push notifications wake the app.

## Consequences
- Need a host for the worker (e.g. Fly.io/Render, Singapore region) and health monitoring.
- Offer latency budget: offer visible on driver phone < 3 s after creation (p95) on 3G.
- If the worker is down, offers stall: alert after 30 s of no heartbeat; dispatcher can still assign manually.
