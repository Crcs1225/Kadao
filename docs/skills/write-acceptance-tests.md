# Skill: turn acceptance criteria into tests

1. Open the task in `docs/roadmap/phase-*.md`. List its TCs.
2. For each **[auto]** TC choose the lowest level that proves it:
   - pure rule → Vitest in `packages/core`;
   - permission / isolation / backend function → `convex-test` in `packages/backend/convex`;
   - timer / webhook / sync → `convex-test` with fake timers (`vi.useFakeTimers` + `t.finishAllScheduledFunctions`);
   - user flow → Playwright (web) or Maestro (mobile).
3. Name the test with the TC ID: `it("TC-P1-06-03 decline with no free skips moves driver to back", …)`.
4. Use fixed clocks (`now = "2026-12-01T08:00:00+08:00"`) and seeded IDs.
5. **[manual]** TCs go into the release checklist; **[field]** TCs into the field test plan.
6. Tick the TC in the roadmap file when it passes in CI.
