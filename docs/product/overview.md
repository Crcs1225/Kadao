# Product overview

Owner: @Marc · Status: Accepted · Last reviewed: 2026-11-28
Sources: *Bolinao Local Travel App: Business Plan* and *Features and Roles Spec* (Nov 24, 2026).

Product name: **Kadao** (domain to be bought later). Bolinao is the first tenant.

## One-liner

Kadao is a local travel booking app, starting in Bolinao, where commuting tourists book TODA tricycle and motorbike drivers, multi-stop tours, verified guides and resorts in one place, with TODA and LGU approval behind it.

## Problem

- Commuting tourists cannot book a ride or multi-stop trip ahead of time.
- Drivers get no advance bookings and cannot be rebooked by tourists they served well.
- Small resorts are invisible online; some operate without a business permit.
- Tourists with their own car still want someone who knows roads, food and photo spots.

> These are hypotheses. Validate with short interviews of tourists, drivers and resort owners while showing the demo (task B-01).

## Services

| Service | What the user gets | Pilot? |
| --- | --- | --- |
| Ride booking | One-way trip or resort pick-up at TODA fare + visible booking fee | Yes |
| Tour packages | Arkila / full-service multi-stop trip with cutoff and overtime rules | Simple packages, weeks 3–4 |
| Resort booking | Verified / pending / unverified listings, linked driver pick-up | Booking requests, weeks 3–4 |
| Guides | LGU-certified guide, optional photographer-assistant | No (Phase 2) |

## Surfaces

| Surface | App | Roles |
| --- | --- | --- |
| Mobile app (one build) | `apps/mobile` | Tourist, Driver, Guide |
| Web app (one build) | `apps/web` | Resort, TODA dispatcher, Admin, LGU viewer, Accountant |

## Roles

| Role | Does | Approved by |
| --- | --- | --- |
| Tourist | Books, pays fee, reviews, reports, rebooks | Self sign-up |
| Driver | Checks in, accepts offers, runs trips, earns fare + fee share | TODA + admin |
| Guide | Offers guiding/photography, sets availability | LGU/tourism certificate + admin |
| Resort | Lists rooms, takes bookings, requests pick-ups | Admin, permit checked |
| TODA dispatcher | Watches queue, accepts for drivers without smartphones | TODA officers |
| Admin | Fares, fees, verification, disputes, suspensions, payouts | Platform owner |
| LGU viewer | Read-only: fares, permits, incidents, booking totals | LGU |
| Accountant | Processes cash refund requests only | Admin |

## Business model

Rides are the hook; tours, restaurant and resort bookings and the **Kadao Business** subscription (business tools, ₱200/month proposed, first 6 months free at launch) carry income.
At ₱5 platform share × 30 trips/day, rides alone make ~₱4,500/month. Full model, tiers and launch offers: [business-model.md](business-model.md).

## Pilot scope

One terminal, 15–20 affiliated drivers, 3 tourist spots, 2–3 verified resorts, one month. See [roadmap](../roadmap/roadmap.md).

## Explicitly out of the MVP

Guides and photographer bundles, advance bookings, motorbike drivers, automatic overtime billing, nearest-driver dispatch, wallet top-ups, paid listings.

## Pilot success measures (targets agreed with TODA before launch)

1. Share of offers accepted within the 30-second window
2. Completed vs cancelled / no-show trips
3. Complaints about off-app deals or queue unfairness
4. Driver earnings vs a normal day on the line
5. Tourist ratings and rebooking rate
