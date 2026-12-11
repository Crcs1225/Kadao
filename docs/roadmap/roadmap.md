# Roadmap

Owner: @Marc · Status: Accepted · Last reviewed: 2026-12-10

## Where Kadao is today (2026-12-10)

- **The website is live** at kadao.app, with every console. It cannot take bookings yet: a Super Admin must publish the fees, the operations settings and the ride rates (R-01). kadao.app/healthz shows what is missing.
- **The phone app is not released.** Its screens work against staging, but it has never run on a real phone, and people who sign up on the website cannot sign in to it yet (R-16).
- **Payments** go to Kadao's own GCash or Maya QR and an admin confirms each one. A payment gateway is still to come (C-08).
- **Rides are private charters** (decided 2026-12-07): Kadao sets the price, drivers contract with Kadao, and there is no TODA partnership or terminal.

What each role can do: [features](../product/features.md). What is left before the first real ride: [launch checklist §10](launch-checklist.md#10-pilot-readiness-backlog-agreed-2026-12-10).

## Next, in order

| # | Step | Who | Why now |
| --- | --- | --- | --- |
| 1 | Publish fees, settings and ride rates; add the GCash/Maya QR | Owner | Nothing can be booked until this is done |
| 2 | Start the legal work: driver contract, NPC registration, insurance, BIR | Owner | Takes the longest |
| 3 | Phone sign-in with the website's accounts (R-16) | Code | Tourists cannot use the phone app without it |
| 4 | A test build on real phones (R-02): GPS, push, offer sound, battery | Code + owner | Cannot be tested any other way |
| 5 | Call the local emergency numbers and enter them in Admin → Settings (R-20) | Owner | Only 911 is listed today |
| 6 | Test a trip at a real no-signal spot (R-17, built 2026-12-11) | Code + owner | Some Bolinao spots have no signal |
| 7 | Practice run in Bolinao: 10 bookings with real drivers, one cancellation, one SOS | Both | Last check before real tourists |
| 8 | Pilot: 15–20 drivers for a month, then Gate 1 | Both | — |

The website can start a small pilot after steps 1, 2, 5 and 7 without waiting for the phone app: tourists and drivers can both work from a phone browser, but the driver's page must stay open to hear offers.

## Phases

| Phase | When | Goal | Status |
| --- | --- | --- | --- |
| [0 — Demo MVP](phase-0-demo-mvp.md) | 30 Nov – 18 Dec 2026 | A working, deployed demo | Built; the interviews and partner meetings are the owner's |
| [1 — Pilot](phase-1-pilot-mvp.md) | Jan – Feb 2027 | Real rides with 15–20 drivers for a month | Mostly built early; see the open items there |
| [2 — Expand in Bolinao](phase-2-expand-bolinao.md) | Mar – May 2027 | Income beyond rides | Guides, restaurants and stays built early |
| [3 — More towns](phase-3-multi-town.md) | Jul 2027+ | Repeatable town onboarding | Not started |

## What waits for someone outside

| Needs | Blocks | Does **not** block |
| --- | --- | --- |
| LGU permits or pilot memorandum (Q6, Q11) | Pilot go-live | Building and testing |
| Lawyer: driver contract, terms, privacy (Q9, Q10) | Pilot go-live | Building and testing |
| Passenger insurance (Q7) | Pilot go-live | Building and testing |
| Payment gateway (Q8, Q18) | Automatic payments, "ride now" | The pilot: QR payments are confirmed by hand |

## Gate 1 — continue to Phase 2?

Admin → **Weekly Report** shows the first five every week, with met or missed.

| Measure | Target |
| --- | --- |
| Offers accepted within the window | ≥ 80 % |
| Completed / (completed + cancelled + no-show), paid trips only | ≥ 85 % |
| Complaints an admin confirmed | ≤ 2 per week |
| Tourist rating | ≥ 4.3 / 5; returning tourists ≥ 15 % |
| Incidents | No unresolved serious safety incident |
| Driver earnings vs their usual day | ≥ 100 % (no driver worse off on average; compare by hand) |
| LGU | Written agreement to continue |

## Gate 2 — expand to another town?

| Measure | Proposed target |
| --- | --- |
| Monthly revenue vs running costs (Q13) | ≥ break-even for 2 consecutive months |
| Share of revenue from tours + resorts | ≥ 60 % |
| Verified resorts | ≥ 10, with ≥ 50 % of bookings online |
| Operational load | Admin work ≤ 1 FTE for Bolinao |
| Interest from another LGU | Signed letter of intent |

## Task ID scheme

Demo build `D-nn`, business track `B-nn`, later phases `P<phase>-nn`, launch backlog `R-nn`. Test cases `TC-<task>-<mm>`.
Status per task: `Todo` · `In progress` · `Blocked (external)` · `Done` · `Replaced`.
