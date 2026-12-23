# Testing guidelines

Owner: @Marc · Status: Accepted · Last reviewed: 2026-11-28

## Pyramid

| Level | Tool | Scope | Runs |
| --- | --- | --- | --- |
| Unit | Vitest | `packages/core` rules, pure helpers | Every commit (`npm test`) |
| Backend | Vitest + `convex-test` | Convex queries/mutations, auth checks, scheduler | Every PR touching `packages/backend` |
| Integration | Vitest + `convex-test` | Offer timeouts (scheduler), webhooks (HTTP actions), sync mutation | Every PR |
| Staging E2E | Playwright (`e2e/`) | Journeys through the staging backend as each role (book, pay, confirm, drive, refund, access rules), and every page of the web app opened by the account that uses it | After each staging deploy, every morning, and by hand |
| Mobile E2E | Maestro | Tourist booking, driver offer, offline trip end | Nightly + before release |
| Manual / field | Checklist | Real phones at the terminal, no-signal spots | Before each pilot milestone |

Targets: `packages/core` ≥ 90 % line coverage; every public Convex function has an allow **and** a deny test.

## Acceptance criteria format

Each roadmap task has acceptance criteria (AC) and test cases (TC).

- **AC** are short, verifiable statements: "A tourist sees fare, fee and total before paying."
- **TC** use Given / When / Then and an ID: `TC-P1-04-02` = phase 1, task 04, case 02.
- Tag each TC: **[auto]** (must be automated), **[manual]** (checklist), **[field]** (tested on site with real drivers/phones).

```
TC-P1-06-03 [auto] Decline with no free skips left moves driver to back
Given drivers A, B, C are in the ride line and A has used all free skips
When A declines an offer
Then the line is B, C, A
```

## Rules

- A task is not done until its **[auto]** TCs exist and pass in CI.
- Bugs get a failing test first, then the fix.
- Tests use fixed clocks and seeded IDs; no real network, no sleeps.
- Test data uses the fake tenant `bolinao-dev`; never real people's names or numbers.
- Field tests produce a short report in `docs/field-tests/YYYY-MM-DD.md`.

## Staging tests (`e2e/`)

They run against staging (kadao.vercel.app and the dev Convex deployment) with the demo accounts, on every pull request from `sandbox` into `main` (`ci.yml` → `staging-e2e.yml`), every morning at 06:40 Manila time, and by hand from GitHub Actions ("Staging tests" → Run workflow). A failed run keeps its report and traces as the `staging-test-report` artifact. Never point them at production: they book, pay with demo payments and cancel.

- `e2e/api/`: journeys through the backend, the way the apps call it: catalog, private rides (every trip type, booking rules, pay, cancel with refund), QR payments (submit, admin rejects), trips with a driver (tour with overtime, resort pick-up), stays (deposit and refund approval), restaurant pre-orders, guides, and access rules.
- `e2e/web/`: every page in `apps/web/src/app`, found at run time, so a new page is covered without editing the tests. Each is opened in a browser by its role and must load its data with no error screen, no uncaught error and no redirect.
- Each test undoes what it booked (cancels, declines or refunds). A resort pick-up's stay cannot be cancelled, so that test uses one room-night today and skips when no demo resort has a free room tonight.
- Run them locally: `KADAO_E2E_STAFF_PASSWORD=… npm run test:staging` (first `npx -w @kadao/e2e playwright install chromium`). The staff password is the staging `DEMO_STAFF_PASSWORD`, stored as the `STAGING_STAFF_PASSWORD` GitHub secret.
