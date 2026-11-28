# Skill: change tenant settings (fares, fees, queue rules)

Settings come from TODA agreements and LGU approval. They are data, not code — except the seed/example values in `BOLINAO_PILOT`.

1. Record the decision in `docs/product/open-questions.md` (answer, source, date) and close the question.
2. In the admin console, create a **new version** (fare table or settings). Never edit an approved version.
3. Enter the `lgu_approval_ref` (ordinance/resolution number) and `effective_from` date.
4. Verify in staging that `fareTableInForce()` picks the new version from its date and that quotes match the approved table.
5. Update `BOLINAO_PILOT` in `packages/core/src/tenant.ts` only if the dev/seed defaults should change, and update tests.
6. Announce the change to TODA dispatchers and drivers before the effective date.
