# Kadao project structure

Owner: @Marc · Status: Proposed · Last reviewed: 2026-11-29

Keep the existing monorepo and organize application code by product feature inside each app. The route tree should tell you how users navigate. A feature directory should tell you where to change a workflow. Keep pure business rules in `@kadao/core` and put authoritative decisions and writes in Convex. This extends the existing architecture and coding guidelines. [Architecture overview](../architecture/overview.md) · [Coding guidelines](coding.md)

## Target layout

This tree shows representative folders. Add a folder when it has code to own.

```text
apps/
  mobile/
    assets/                        bundled photos, sounds, fonts
    src/
      app/                         Expo Router screens, layouts, deep links
      features/
        auth/
        booking/
        dispatch/
        resorts/
        safety/
      components/ui/               reusable React Native controls
      lib/                         app-wide session, providers, formatting
  web/
    src/
      app/                         Next.js pages, layouts, route handlers
        (console)/
          admin/
          dispatcher/
          lgu/
          resort/
        auth/
      features/
        admin/
        dispatch/
        lgu/
        resorts/
      components/ui/               reusable browser controls
      lib/                         app-wide providers, formatting, server auth
      proxy.ts                     request-level session and route checks
packages/
  backend/
    convex/
      schema.ts
      bookings.ts                  registered Convex functions
      dispatch.ts
      safety.ts
      crons.ts
      lib/                         server-only implementations and helpers
      _generated/                  generated Convex references and types
    test/                          shared backend fixtures
    scripts/                       smoke checks and operator scripts
  core/src/                        pure rules, types, unit tests
  ui/                              design tokens, theme, portable UI helpers
  tsconfig/                        shared TypeScript configuration
docs/
  architecture/
  guidelines/
  roadmap/
```

## Where code belongs

| Code | Home | Kadao example |
| --- | --- | --- |
| Route entry | App's `src/app/` | Parse the booking ID, own route metadata or layout, and mount the booking screen. Small route-only screens can stay here. |
| Feature workflow | App's `src/features/<feature>/` | Booking detail, checkout, and fare displays live together. Keep feature-specific forms, hooks, and tests next to their callers. |
| App-wide UI | App's `src/components/ui/` | Button, input, card, and dialog primitives with accessibility and visual states. A fare breakdown belongs with booking. |
| App-wide infrastructure | App's `src/lib/` | Convex provider, session wiring, or currency formatting. A feature-specific photo picker belongs with safety. |
| Shared UI foundations | `packages/ui` | Color tokens, theme CSS, and portable UI behavior such as the server countdown hook. Web and mobile retain their platform-specific UI. |
| Reusable domain rule | `packages/core/src/` | Integer-centavo fare math, rotation rules, permit tiers, and legal booking transitions. Pass the inputs and clock values in. |
| Authorization and state changes | `packages/backend/convex/` | Check the actor, tenant, and booking owner, then commit payment, ledger, and state changes together. |

### Dependency direction

```text
route -> app feature -> generated Convex references and types
                    -> app UI and app infrastructure
                    -> shared tokens and pure domain rules
Convex function -> server implementation -> pure domain rules
```

Apps import Convex through the existing `@kadao/backend/api` and `@kadao/backend/dataModel` exports. Convex implementations stay server-side. Keep `core` independent of React, React Native, Next.js, Convex, storage, and network access. Mobile and web own their UI implementations separately.

Use a small, named interface where another feature actually needs the behavior. Keep imports inside the feature for private files. Add a shared module when it centralizes a real rule or gives several callers a simpler interface. A wrapper that forwards every argument to an existing function usually earns its place only when it owns behavior such as validation, retry, or error mapping.

### Example feature

```text
apps/mobile/src/
  app/tourist/checkout/[bookingId].tsx
  features/booking/
    checkout-screen.tsx
    booking-detail-screen.tsx
    fare-breakdown.tsx
    checkout-errors.ts
packages/backend/convex/
  bookings.ts
  bookings.test.ts
packages/core/src/
  pricing.ts
```

The checkout route reads the route parameter. The screen renders a server quote, tracks the selected method and pending state, and maps typed errors to user messages. The payment mutation verifies the requested payment intent against the live credit balance and commits the outcome atomically. The pure price calculation remains independently testable.

## File size

Use **300 lines as a review signal** for handwritten application files. At around 300 lines, check whether the file owns distinct responsibilities that would be easier to maintain separately. Split where each resulting module has a clear job and keeps related behavior together. Route entries will usually be much shorter. Cohesive files, tests, and schemas can reasonably exceed 300 lines. Generated files follow their generator. Review this alongside the [coding guidelines](coding.md).

## Practices for both apps

1. **Use the domain's words.** Name files and functions for actions such as `requestPickup`, `approveFareTable`, and `respondToOvertime`. Use kebab-case for feature filenames and PascalCase for React component names. Follow the existing TypeScript and import conventions. [Coding guidelines](coding.md)
2. **Give each state one owner.** Use Convex queries for server state. Use local React state for selected tabs, pending actions, and form drafts. Use route parameters for shareable navigation state. Derive displayed values during render when the source values are already available.
3. **Keep user intent explicit.** Model credit-only payment distinctly from wallet payment. Bind approvals to the version or proposal that the user saw. Include an idempotency key when retries can create a second side effect. Test the operation when data changes between display and submit.
4. **Enforce invariants where state changes.** Validate inputs and enforce roles, tenant isolation, ownership, and legal state transitions in the backend. Use app route gates to guide navigation. Write related records and schedule work in the same transaction where the operation requires it.
5. **Make time and money predictable.** Use integer centavos and persisted UTC timestamps. Convert to tenant-local dates and format money at the edge. Store the quoted settings version when a later step must honor the original fare, cutoff, or rate.
6. **Design for failure.** Handle loading, empty, error, and pending states in the feature. Show an actionable failure beside the action that failed. Where offline operation is supported, distinguish saved locally, syncing, and confirmed by the server. Keep secrets, exact locations, and private reports out of client logs.
7. **Scale reads deliberately.** Use indexed tenant and ownership lookups and paginate growing lists. Give dashboards explicit date ranges and use maintained aggregates where exact counts would otherwise need large scans. Keep subscriptions scoped to what the current screen needs.
8. **Test through the interface callers use.** Put deterministic rule tests in core, permission and transaction tests beside Convex functions, and interaction tests beside features when the app tooling supports them. Use end-to-end checks for the critical tourist, driver, and console flows. Cover denied access, concurrent updates, and legacy rows where relevant. [Testing guidelines](testing.md)

## Platform-specific practices

| Mobile | Web |
| --- | --- |
| Keep Expo Router layouts, role gates, and deep-link entries close to their routes. | Keep layouts, metadata, and route handlers in the App Router tree. |
| Own device permissions, location, audio, secure storage, and share sheets in the mobile feature or infrastructure module that uses them. | Use Server Components for route framing where practical. Put reactive Convex subscriptions, forms, and browser interactions in the relevant client modules. |
| Provide visible fallbacks for slow connections, permission denial, and stale data. Verify location, audio, and links on a real phone when those flows change. | Keep server credentials and session helpers in server-only modules. Verify keyboard navigation, visible focus, and small viewports for consoles. |
| Use accessible labels, large touch targets, and list virtualization when datasets grow. | Give tables semantic headers and predictable sorting, filtering, and pagination. |

## Adoption order

1. Move one cohesive feature during its next planned change. Start with checkout on mobile or the admin console on web, where separating a workflow from routing gives the clearest payoff.
2. Keep route paths, deep links, public Convex function names, and behavior stable while moving files. Split by screens or responsibilities only where the feature becomes easier to follow.
3. Move feature-specific code out of broad `components/` and `lib/` folders as those areas are touched. Let app-wide primitives stay shared. Promote code into a workspace package when both apps genuinely need the same behavior.
4. Verify each move with `npm run typecheck`, `npm run lint`, `npm test`, and the affected route or workflow. Keep structural moves reviewable separately from pricing, permission, or schema changes.

Start reviews by asking where a developer would look to change the behavior, which interface owns its invariants, and which test would catch a regression.
