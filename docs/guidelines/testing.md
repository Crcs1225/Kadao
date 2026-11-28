# Testing guidelines

Owner: @Marc · Status: Accepted · Last reviewed: 2026-11-28

## Pyramid

| Level | Tool | Scope | Runs |
| --- | --- | --- | --- |
| Unit | Vitest | `packages/core` rules, pure helpers | Every commit (`npm test`) |
| Backend | Vitest + `convex-test` | Convex queries/mutations, auth checks, scheduler | Every PR touching `packages/backend` |
| Integration | Vitest + `convex-test` | Offer timeouts (scheduler), webhooks (HTTP actions), sync mutation | Every PR |
| Web E2E | Playwright | Console flows per role | Every PR to `main` |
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
