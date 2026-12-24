# Coding guidelines

Owner: @Marc · Status: Accepted · Last reviewed: 2026-11-28

## General

- **File size:** Around 300 lines in a handwritten application file, review whether distinct responsibilities should be split. Keep cohesive code together. Tests and schemas may exceed this guideline, and generated files follow their generator. See [project structure](project-structure.md#file-size).

- **TypeScript strict** everywhere; `noUncheckedIndexedAccess` on in shared packages. No `any`; use `unknown` and narrow.
- **Domain language** from the [glossary](../product/glossary.md) in names: `bookingFee`, `rotation`, `freeSkipsPerDay`, not `fee2`, `list`, `skips`.
- **Money:** `Centavos` (integer). Never floats, never strings. Format only at the edge with `formatPeso()`.
- **Time:** pass `now` in; never call `Date.now()` in `packages/core`. Store UTC, display `Asia/Manila`.
- **Errors:** throw typed errors in core (`class OfferExpiredError extends Error`); give each code its sentence in `packages/core/src/errors.ts`. Never swallow errors silently.
- **No magic numbers** for business rules: they come from `TenantConfig` / settings versions.
- Prefer small pure functions and plain data over classes.
- Comments explain *why* (a TODA rule, an LGU constraint), not *what*.

## Where code goes

| Kind of code | Location |
| --- | --- |
| Business rule (pricing, queue, tiers, ledger, permissions) | `packages/core` + tests |
| Schema, queries, mutations, auth checks | `packages/backend/convex` |
| Timers, crons, webhooks | `packages/backend/convex` (scheduler, `crons.ts`, `http.ts`) |
| Routes and navigation (thin: read params, mount the screen) | `apps/mobile/src/app/<role>/…`, `apps/web/src/app/(console)/<role>/…` |
| Feature screens, forms, hooks and feature-only helpers | `apps/<app>/src/features/<feature>/` |
| App-wide UI primitives | `apps/<app>/src/components/ui` |
| App-wide infrastructure (providers, session, formatting, error messages) | `apps/<app>/src/lib` |

See [project structure](project-structure.md) for the feature folders and dependency direction.

Never duplicate a rule in an app. If you need it in two places, it belongs in core. The same goes for wording, dates and amounts: see [ADR 0007](../architecture/decisions/0007-deep-modules.md). Apps show the amounts the server gives; they never add them up.

## Mobile (Expo / React Native)

- Expo Router file routes under `src/app`; non-route code outside it.
- Add packages with `npx expo install <pkg>` from `apps/mobile`.
- Read the versioned Expo docs for SDK 58 before using an API (see `apps/mobile/AGENTS.md`).
- Driver screens: text-first, large tap targets (≥ 48 dp), readable in sunlight (high contrast), work on Android 10+ low-end devices.
- All tourist-facing strings through the i18n helper once it lands (P1-01).
- Offline-capable flows use the sync queue; never block the UI on network after booking acceptance.

## Web (Next.js 16)

- App Router; Server Components by default; `"use client"` only for interactivity.
- Mutations via Server Actions or route handlers that check role and tenant **on the server**.
- Read `node_modules/next/dist/docs/` for this Next version before using an API (see `apps/web/AGENTS.md`).
- Tailwind for styling; support light and dark.
- Tables that grow (bookings, queue, refunds) are paginated server-side.
- A new table gets an entry in `packages/backend/convex/lib/tableRules.ts`: whether it holds personal data, whose, how long it is kept, and what "Reset demo data" does with it. Periods live in `RETENTION_DAYS` (`packages/core/src/retention.ts`).

## Formatting and linting

- ESLint configs per app (`eslint-config-expo`, `eslint-config-next`). `npm run lint` must pass.
- Prettier defaults (2 spaces, 120 cols, double quotes in web/core, single in mobile to match Expo template — keep each file consistent).
- Imports: external, then `@kadao/*`, then `@/` local; blank line between groups.

## Definition of done (every task)

- [ ] Acceptance criteria in the roadmap task pass, with the listed test cases automated where marked **[auto]**
- [ ] `npm run typecheck && npm run lint && npm test` green
- [ ] Docs updated (glossary, architecture, roadmap status) in the same PR
- [ ] Security checklist applied if touching auth, roles, Convex function auth, payments, ledger, documents, location
- [ ] Works on a low-end Android device / narrow web viewport where relevant
