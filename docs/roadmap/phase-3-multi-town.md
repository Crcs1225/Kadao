# Phase 3 — More towns

Target: Jul 2027+ (after Gate 2) · Status: Todo
Goal: onboard a second municipality without rebuilding, and put money handling on a licensed footing.

## Task list

| ID | Task | Depends | Status |
| --- | --- | --- | --- |
| P3-01 | Tenant onboarding toolkit | Gate 2 | Todo |
| P3-02 | Second municipality launch | P3-01 | Todo |
| P3-03 | Licensed payment partner for held funds | Q9 | Todo |
| P3-04 | Paid resort listings and promotion | Gate 2 | Todo |
| P3-05 | Cross-tenant platform reporting | P3-02 | Todo |
| P3-06 | Regional / multi-tenant staff roles | P3-02 | Todo |

---

## P3-01 Tenant onboarding toolkit

**AC**
1. Platform admin creates a tenant with timezone, settings, fare table, terminals, emergency numbers — no code changes.
2. Tenant-specific feature flags.
3. Onboarding checklist mirrors Phase 0 (TODA, LGU, terms) per tenant.

**TC**
- TC-P3-01-01 [auto] Given a new tenant created from the console, then it can take a sandbox booking end to end.
- TC-P3-01-02 [auto] Given two tenants, then no query from tenant A's users returns tenant B data (auth test suite per public function).

## P3-02 Second municipality launch

**AC**
1. Phase 0 exit checklist completed for the new tenant.
2. Pilot run with the same Gate 1 measures.

**TC**
- TC-P3-02-01 [field] Given the new town's dry run, then 10 end-to-end bookings succeed.

## P3-03 Licensed payment partner

**AC**
1. Funds held (deposits, credits) by a licensed partner per legal advice.
2. Migration of existing balances with full reconciliation.

**TC**
- TC-P3-03-01 [auto] Given migration, then Σ balances before = Σ balances after, per user, to the centavo.

## P3-04 Paid resort listings and promotion

**AC**
1. Verified resorts can buy promoted placement; clearly labeled "Sponsored".
2. Promotion never ranks a non-verified resort above verified ones.

**TC**
- TC-P3-04-01 [auto] Given a sponsored pending resort, then it still ranks below all verified resorts.

## P3-05 Cross-tenant platform reporting

**AC**
1. Platform owner sees aggregates across tenants; no personal data.

**TC**
- TC-P3-05-01 [auto] Given the platform report, then it contains no user-level rows.

## P3-06 Regional / multi-tenant staff roles

**AC**
1. A staff user can hold roles in several tenants and switch between them; every action records the tenant.

**TC**
- TC-P3-06-01 [auto] Given a user admin in A and viewer in B, when in B, then mutations are denied.
