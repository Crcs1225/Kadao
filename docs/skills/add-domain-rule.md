# Skill: add or change a domain rule

Use when a business rule changes: pricing, queue/rotation, verification tiers, credit ledger, permissions.

1. **Find the source.** Which agreement or decision says so? (TODA meeting, LGU ordinance, open question #.) Note it in the PR.
2. **Update the glossary** if a new term appears (`docs/product/glossary.md`).
3. **Write a failing test** in `packages/core/src/*.test.ts` using Given/When/Then naming.
4. **Implement** in the matching module of `packages/core/src/`:
   - pure function, plain data in/out, no `Date.now()`, no I/O;
   - money in `Centavos`;
   - configurable values go in `TenantConfig`, not constants.
5. **Export** from `packages/core/src/index.ts`.
6. **Mirror on the server** if the rule must be enforced (Convex mutation, scheduler, cron) — never only on the client.
7. **Update docs**: the relevant architecture doc (`dispatch-engine.md`, `payments.md`, …) and roadmap task status.
8. **Check**: `npm test && npm run typecheck && npm run lint`.
