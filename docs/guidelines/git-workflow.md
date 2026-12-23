# Git workflow

Owner: @Marc · Status: Accepted · Last reviewed: 2026-11-28

## Branches

- `main` is production (kadao.app: production Convex, production Clerk). Protected: changes arrive only by a pull request **from `sandbox`**, with green CI (the "Production comes from sandbox" check refuses any other source).
- `sandbox` is staging (kadao.vercel.app: dev Convex, dev Clerk). Protected: pull request with green CI. Every feature lands here first and is tested on staging.
- Promote with a pull request `sandbox` → `main`, merged with a **merge commit** (not squash), so the two branches never drift.
- Work branches (open the pull request into `sandbox`): `<type>/<task-id>-<slug>`, e.g. `feat/P1-06-rotation-queue`, `fix/P1-05-webhook-idempotency`, `feat/D-04-offer-timeouts`.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/): `feat(core): add decline skip logic (P1-06)`.
Types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `ci`. Scope = package or app (`core`, `mobile`, `web`, `worker`, `db`, `docs`).

## Pull requests

- One roadmap task (or a clear slice of one) per PR. Title includes the task ID.
- Description: what, why, linked AC/TCs covered, screenshots for UI, migration notes.
- Checklist from [coding.md → Definition of done](coding.md#definition-of-done-every-task).
- Changes to `roles.ts`, `convex/lib/auth.ts`, payments, ledger or auth need a second reviewer.

## Releases

- Staging: a push to `sandbox` deploys the backend to dev Convex, then checks that every function the apps call is deployed (`scripts/check-deployed-functions.mjs`). Vercel builds `sandbox` (its production branch) with the dev environment. The staging tests run on the pull request into `main` (see `docs/guidelines/testing.md`).
- Production: a push to `main` deploys production Convex, triggers the Netlify build, runs the same function check and the live smoke test. See [netlify-deploy.md](../demo/netlify-deploy.md).
- Mobile: EAS Build; internal track for TODA testers, then production. OTA updates (EAS Update) only for JS-only fixes; anything touching native modules needs a new build.
- Tag releases `mobile-vX.Y.Z`, `web-YYYY.MM.DD`.

## CI

Decided 2026-12-23: quick on the way to staging, everything on the way to production.

- Pull request into `sandbox`, and the push after it: typecheck and lint on one machine, unit tests on another, only for packages the change can affect (Turborepo cache), with the installed packages kept until a package file changes. Vercel builds the website.
- Pull request `sandbox` → `main`: all of that without the cache, both website builds, the Netlify release preview and the staging tests. Do not merge before all are green.
- A test that reads a file of a package it does not depend on must name it in that package's `turbo.json` (see `packages/core/turbo.json`), or the cache hides a break.
