# Roadmap

Owner: @Marc · Status: Proposed · Last reviewed: 2026-11-28

**Strategy: demo first, approvals in parallel.** With AI-assisted development the build is not the slow part; TODA and LGU approvals are. So we build a working demo MVP in 3 weeks with mocked payments and sample fares, and use it to win the TODA and LGU agreements. Nothing in the build waits for paperwork; only the **live pilot with real money and real drivers** does.

```
 Phase 0: Demo MVP     Phase 1: Pilot hardening → Pilot   Gate 1   Phase 2: Expand    Gate 2   Phase 3
 30 Nov – 18 Dec 2026  Jan 2027 (4 wk)   Feb 2027 (4 wk)  early    Mar – May 2027     Jun      Jul 2027+
 build + pitch         real payments,    one terminal,    Mar      guides, advance,   2027     more towns
                       offline, store    15–20 drivers             online resorts
 ─────────────────────────────────────────────────────────
 Business track: demo to TODA (Dec) → TODA agreement + fares (Jan) → LGU approval (Jan) → pilot go-live (Feb)
```

| Phase | When | Goal | Exit |
| --- | --- | --- | --- |
| [0 — Demo MVP](phase-0-demo-mvp.md) | **30 Nov – 18 Dec 2026** | Working, deployed end-to-end demo to present the business | Demo shown to TODA |
| [1 — Pilot](phase-1-pilot-mvp.md) | Jan 2027 hardening · Feb 2027 pilot | Real payments, OTP, offline, store release; run one terminal for a month | **Gate 1** |
| [2 — Expand in Bolinao](phase-2-expand-bolinao.md) | Mar – May 2027 | Income beyond rides: guides, advance bookings, online resort booking, Kadao Business subscriptions | **Gate 2** |
| [3 — More towns](phase-3-multi-town.md) | Jul 2027+ | Repeatable tenant onboarding | — |

## What actually gates what

| Needs outside approval | Blocks | Does **not** block |
| --- | --- | --- |
| TODA agreement, fares (Q1–Q4) | Real drivers in the pilot | Demo, all of Phase 1 build |
| LGU approval (Q6, Q11) | Pilot go-live | Demo, Phase 1 build |
| Payment aggregator (Q8) | Real money | Demo uses mock checkout |
| Lawyer (Q9, Q10) | Go-live terms, refunds | Demo, build |
| Insurance (Q7) | Go-live | Demo, build |

If approvals come early, the pilot moves up: hardening can finish in 2–3 weeks.

## Gate 1 — continue to Phase 2? (targets set with TODA before launch)

| Measure | Proposed target |
| --- | --- |
| Offers accepted within the window | ≥ 80 % |
| Completed / (completed + cancelled + no-show) | ≥ 85 % |
| Queue-unfairness or off-app-deal complaints | ≤ 2 substantiated per week |
| Driver earnings vs normal day on the line | ≥ 100 % (no driver worse off on average) |
| Tourist rating | ≥ 4.3 / 5; rebook rate ≥ 15 % |
| TODA and LGU | Written agreement to continue |
| Incidents | No unresolved serious safety incident |

## Gate 2 — expand to another town?

| Measure | Proposed target |
| --- | --- |
| Monthly revenue vs running costs (Q13) | ≥ break-even for 2 consecutive months |
| Share of revenue from tours + resorts | ≥ 60 % |
| Verified resorts | ≥ 10, with ≥ 50 % of bookings online |
| Operational load | Admin work ≤ 1 FTE for Bolinao |
| Interest from another LGU | Signed letter of intent |

## Task ID scheme

Demo build `D-nn`, business track `B-nn`, later phases `P<phase>-nn`. Test cases `TC-<task>-<mm>`.
Status per task: `Todo` · `In progress` · `Blocked (external)` · `Done`.
