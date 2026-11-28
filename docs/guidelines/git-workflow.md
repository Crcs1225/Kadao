# Git workflow

Owner: @Marc · Status: Accepted · Last reviewed: 2026-11-28

## Branches

- `main` is always releasable. Protected: PR + 1 review + green CI.
- Work branches: `<type>/<task-id>-<slug>`, e.g. `feat/P1-06-rotation-queue`, `fix/P1-05-webhook-idempotency`, `feat/D-04-offer-timeouts`.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/): `feat(core): add decline skip logic (P1-06)`.
Types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `ci`. Scope = package or app (`core`, `mobile`, `web`, `worker`, `db`, `docs`).

## Pull requests

- One roadmap task (or a clear slice of one) per PR. Title includes the task ID.
- Description: what, why, linked AC/TCs covered, screenshots for UI, migration notes.
- Checklist from [coding.md → Definition of done](coding.md#definition-of-done-every-task).
- Changes to `roles.ts`, `convex/lib/auth.ts`, payments, ledger or auth need a second reviewer.

## Releases

- Web: deploy on merge to `main` (staging), promote to production manually.
- Mobile: EAS Build; internal track for TODA testers, then production. OTA updates (EAS Update) only for JS-only fixes; anything touching native modules needs a new build.
- Tag releases `mobile-vX.Y.Z`, `web-YYYY.MM.DD`.

## CI (set up during the demo sprint)

`npm ci` → `npm run lint` → `npm run typecheck` → `npm test` → `npm run build` → Playwright (web). Turborepo remote cache optional.
