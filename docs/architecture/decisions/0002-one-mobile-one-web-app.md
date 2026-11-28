# 0002. One mobile app and one web app, role-gated

Date: 2026-11-28 · Status: Accepted

## Context
The spec lists five surfaces (tourist, driver, guide apps; resort dashboard; admin/LGU console). Separate store listings triple release work, and a driver may also be a tourist on another day.

## Decision
- `apps/mobile`: one Expo build. Route groups per role (`/tourist`, `/driver`, `/guide`). After sign-in, the user's active role picks the home route; users with several roles can switch.
- `apps/web`: one Next.js build. `(console)` route group with a section per role (`/resort`, `/dispatcher`, `/admin`, `/lgu`, `/accountant`), gated by middleware and server-side role checks in Convex functions.

## Consequences
- One store listing, one review cycle, one web deploy.
- Driver bundle includes tourist screens; keep the driver path light (lazy routes, no heavy images) for low-data phones.
- Authorization must never rely on hidden routes; Convex function auth checks are the real gate.
