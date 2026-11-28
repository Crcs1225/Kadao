# Kadao — agent guide

Bolinao local travel app. npm workspaces + Turborepo monorepo. **npm only** (no pnpm/yarn).

- `apps/mobile` — Expo SDK 58, one app for tourist / driver / guide. Read `apps/mobile/AGENTS.md`.
- `apps/web` — Next.js 16, one app for resort / dispatcher / admin / LGU / accountant. Read `apps/web/AGENTS.md`.
- `packages/core` — pure domain rules (no I/O). All business rules live here.
- `packages/backend` — Convex backend. Read `packages/backend/convex/_generated/ai/guidelines.md` before writing Convex code.
- UI: follow `docs/design/design-system.md`, `docs/design/screens.md` and `docs/design/implementation-plan.md`.

Before working, read:
1. `docs/product/glossary.md` — use these terms in code.
2. `docs/guidelines/coding.md` — rules and definition of done.
3. The roadmap task you are working on in `docs/roadmap/phase-*.md` — its AC and TCs are the spec.
4. The matching playbook in `docs/skills/`.

Checks before done: `npm run typecheck && npm run lint && npm test` (and `npm run build` for web changes).
Money is integer centavos. Fairness rules (rotation, skips, timeouts) are enforced on the server, never only on the client.
