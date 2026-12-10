# Phase 0 — Demo MVP (3-week sprint) + partnerships in parallel

Target: **Mon 30 Nov → Fri 18 Dec 2026** · Status: Built and deployed; the business track (B-nn) is open. TODA steps no longer apply (private charters, 2026-12-07)
Goal: a **working, deployed MVP** that shows the full Bolinao story end to end, to pitch TODA, the LGU, resorts and investors.

AI-assisted build, so nothing here waits on outside approvals. Anything that needs TODA, the LGU, lawyers or a payment contract is **mocked or seeded** in the demo and done for real in Phase 1.

```
          Week 1 (30 Nov–4 Dec)     Week 2 (7–11 Dec)          Week 3 (14–18 Dec)
Track D   backend · auth · booking  queue · driver · dispatch  tours · resorts · safety · admin · LGU · deploy
(build)                             ▲ minimum demo: rides only  ▲ full demo
Track B   book TODA + LGU meetings  ──────────────────────────► show demo to TODA (wk 3) → LGU (Jan)
(business)
```

## What the demo fakes (and Phase 1 makes real)

| Demo | Real in Phase 1 |
| --- | --- |
| "Pay with GCash / Maya" → mock checkout that succeeds or fails on tap | Payment aggregator, webhooks (P1-05) |
| Demo accounts + fixed OTP test numbers | Real SMS OTP, rate limits (P1-01) |
| Sample fares and fees (`BOLINAO_PILOT`), marked "example" | TODA fares with LGU approval ref (P1-04) |
| Drivers pre-approved in seed data; upload screen only | Document verification + expiry (P1-02) |
| Check-in by button or QR (unsigned) | Signed terminal QR (P1-03) |
| Trip start/end by code, online | Full offline sync (P1-09) |
| SOS shares location via the phone's share sheet | Queued SOS, live tracking (P1-14) |
| Credits shown; refunds not built | Accountant refund flow (P1-15) |
| Expo Go / preview APK, Vercel preview URL | Play Store / App Store, production (P1-19) |

**UI:** screens follow the [design implementation plan](../design/implementation-plan.md) (steps UI-0 → UI-6 run inside these weeks).

**Not in the demo at all:** payouts, audit export, pen test, i18n, guides, advance bookings, motorbikes.

---

## Track D — Build (demo)

| ID | Task | Week | Full version | Status |
| --- | --- | --- | --- | --- |
| D-00 | Monorepo, docs, domain core | — | — | **Done** |
| D-01 | Convex backend, schema, auth helpers, Bolinao seed data | 1 | P1-04, P1-17 | **Done** |
| D-02 | Sign-in with demo accounts, role routing (mobile + web) | 1 | P1-01 | **Done** (mobile + web) |
| D-03 | Tourist ride booking with quote and mock payment | 1 | P1-05 | **Done** (driver assignment arrives with D-04) |
| D-04 | Rotation queue, 30 s offers, skips, timeouts (server) | 2 | P1-06 | **Done** |
| D-05 | Driver app: check-in, offer screen, trip start/end by code | 2 | P1-03, P1-07, P1-09 | **Done** (code entry; QR camera scan next) |
| D-06 | Dispatcher console: live queue, assisted accept | 2 | P1-08 | **Done** |
| D-07 | Simple tour packages and overtime confirmation | 3 | P1-12 | **Done** |
| D-08 | Resort listings, tiers, booking request, pick-up | 3 | P1-13 | **Done** |
| D-09 | Safety basics: SOS, emergency numbers, report with photo | 3 | P1-14 | **Done** |
| D-10 | Admin: settings, fare table versions, approve drivers/resorts | 3 | P1-02, P1-04 | **Done** |
| D-11 | LGU dashboard and pilot metrics | 3 | P1-17, P1-18 | **Done** |
| D-12 | Ratings and cancellation credit | 3 | P1-10, P1-11, P1-15 | **Done** |
| D-13 | Deploy + demo kit (script, reset, video) | 3 | P1-19 | **Partly done**: reset, [script](../demo/script.md), [deploy steps](../demo/deploy.md), EAS config. Waiting on you: cloud accounts, the public URL and APK, the video |

**Minimum demo (end of week 2):** D-01 → D-06 + D-13. Tourist books a ride, driver gets it by rotation, dispatcher accepts for a no-smartphone driver, trip ends by code.

### D-01 Convex backend, schema, auth helpers, seed data

Uses Convex ([ADR 0006](../architecture/decisions/0006-backend-convex.md)) in `packages/backend/convex`. Done so far: schema, Bolinao seed, `catalog` queries (destinations, ride quote, tours, ranked resorts), 4 `convex-test` tests, local anonymous deployment.

**AC**
1. Convex schema in `packages/backend/convex/schema.ts`: tenants, users/roles, destinations, fare tables, settings, drivers, terminals, queue, bookings, offers, trips, tours, resorts, reviews, incidents, ledger, audit.
2. Auth helpers (`requireProfile`, `requireRole`) used by every public function: tourists see only their own bookings; LGU viewer read-only.
3. Seed: tenant Bolinao, 1 terminal, 6 destinations with example fares, 15 drivers, 3 tours, 4 resorts (2 verified, 1 pending, 1 unverified), demo users per role.
4. `npx convex run seed:run` seeds; a reset mutation restores the seed in < 1 minute. Cloud dev deployment created once a Convex account is linked.

**TC**
- TC-D-01-01 [auto] Given tourist T1, when selecting bookings, then only T1's bookings return.
- TC-D-01-02 [auto] Given the LGU viewer, when updating any table, then it is denied.
- TC-D-01-03 [auto] Given `db:reset`, then seed counts match (15 drivers, 4 resorts, 3 tours).

### D-02 Sign-in and role routing

**AC**
1. Mobile: phone + OTP with fixed test numbers; lands on the home for the user's role.
2. Web: email/password demo accounts; each role lands on its console; other sections 403.
3. Demo role switcher in the mobile app (hidden in production builds).

**TC**
- TC-D-02-01 [auto] Given the demo driver signs in, then the driver home opens.
- TC-D-02-02 [auto] Given the LGU demo account, when opening `/admin`, then 403.

### D-03 Tourist ride booking with quote and mock payment

**AC**
1. Pick a destination; see TODA fare (cash), booking fee (online), total — computed on the server with `quoteRide()`.
2. Mock "GCash / Maya" checkout; on success the booking goes to `offering`.
3. Live status: finding driver → driver assigned (name, photo, plate) → on trip → completed.

**TC**
- TC-D-03-01 [auto] Given fare ₱50 and fee ₱10, then the screen and DB show total ₱60.
- TC-D-03-02 [auto] Given mock payment fails, then the booking stays `pending_payment`.
- TC-D-03-03 [manual] Given a booking, then the tourist screen updates to "driver assigned" without refresh.

### D-04 Rotation queue and offers (server)

**AC**
1. Offers to the next checked-in driver in rotation; 30 s server-owned window; one active offer per booking and per driver.
2. Decline/timeout uses `core/queue` skip rules; next driver gets the offer.
3. Tour bookings use the tour rotation.
4. Creating an offer schedules `internal.offers.expire` with `ctx.scheduler.runAfter(window)` in the same transaction; expiry is exact, no polling.

**TC**
- TC-D-04-01 [auto] Given line [A, B, C], then A gets the offer.
- TC-D-04-02 [auto] Given A has no free skips and declines, then line is [B, C, A] and B gets the offer.
- TC-D-04-03 [auto] Given no response in 30 s, then B gets the offer within 35 s.
- TC-D-04-04 [auto] Given A accepts after expiry, then `offer_expired` is returned.

### D-05 Driver app

**AC**
1. Check in (button or scan terminal QR); see queue position and skips left.
2. Offer screen: pick-up, destination, fare, countdown, big Accept / Decline; sound + vibration.
3. Start trip by entering the tourist's code; end trip and confirm cash fare received.
4. Today's trips and fee share earned.

**TC**
- TC-D-05-01 [manual] Given an offer, then the countdown matches the server window (±2 s).
- TC-D-05-02 [auto] Given a wrong trip code, then start is rejected.
- TC-D-05-03 [manual] Given 2 completed trips, then earnings show 2 × ₱5 fee share.

### D-06 Dispatcher console

**AC**
1. Live queue: checked in, on trip, current offer + countdown.
2. Check drivers in/out; accept an offer for a driver (assisted mode), recorded as such.

**TC**
- TC-D-06-01 [auto] Given an offer to driver A, when the dispatcher accepts for A, then the booking is assigned to A with the dispatcher recorded.
- TC-D-06-02 [manual] Given a driver checks in on the phone, then the console updates within 3 s.

### D-07 Tours and overtime

**AC**
1. 3 seeded packages (spots, order, price, cutoff 5 pm). Tourist books; offered via the tour rotation.
2. Driver taps "Add time / one more stop"; tourist confirms; overtime shown with `overtimeCharge()`.

**TC**
- TC-D-07-01 [auto] Given 61 min past cutoff at ₱100/h + ₱50 return, then ₱250 shown.
- TC-D-07-02 [manual] Given the tourist does not confirm, then no overtime is recorded.

### D-08 Resorts

**AC**
1. Tourist browses resorts ranked by tier then rating, with labels: Verified / Permit pending / Unverified.
2. Verified: "Request booking" → resort dashboard confirms/declines. Others: "Send inquiry".
3. Resort dashboard: listing, rooms, requests, "Request driver pick-up" → creates a ride booking.

**TC**
- TC-D-08-01 [auto] Given the unverified resort, then no booking button, only inquiry.
- TC-D-08-02 [auto] Given a confirmed booking, when pick-up is requested, then a ride booking enters rotation.

### D-09 Safety basics

**AC**
1. SOS during a trip: shares current location + trip details to a chosen contact via the share sheet/SMS; shows Bolinao emergency numbers (placeholder numbers marked "to verify").
2. Report driver with category, text and photo → visible in admin.

**TC**
- TC-D-09-01 [manual] Given SOS pressed, then the share sheet opens with location link and plate.
- TC-D-09-02 [auto] Given a "serious" report, then the driver is suspended and leaves the queue.

### D-10 Admin

**AC**
1. Edit settings (fee, driver share, window, skips, cutoff, overtime) as a new version.
2. Fare table: create draft, mark approved with a reference, see which version is in force.
3. Approve/reject drivers and resorts; set resort permit status → tier updates.

**TC**
- TC-D-10-01 [auto] Given a draft fare table, then quotes keep using the approved version.
- TC-D-10-02 [auto] Given admin changes the booking fee to ₱15, then new quotes show ₱15 and old bookings keep ₱10.

### D-11 LGU dashboard and metrics

**AC**
1. Read-only: approved fare table, resorts by tier, incidents, bookings per day and type.
2. Pilot metrics tile: offers accepted within window %, completion %, average rating.

**TC**
- TC-D-11-01 [auto] Given 8 of 10 offers accepted in window, then 80 % shows.

### D-12 Ratings and cancellation credit

**AC**
1. Tourist rates a completed trip (once); driver average shown.
2. Tourist cancels before acceptance → fee becomes credit; credit balance visible and usable on next booking.

**TC**
- TC-D-12-01 [auto] Given a cancelled booking, when rating, then rejected.
- TC-D-12-02 [auto] Given ₱10 credit, when booking with a ₱10 fee, then the checkout shows the credit used first (₱0 left to pay, "your wallet goes to ₱0.00"), one tap confirms with credit only and the balance becomes ₱0. *(Changed 2026-12-01: the checkout no longer confirms by itself, so the customer always sees their credit being used.)*

### D-13 Deploy and demo kit

**AC**
1. Web on a public URL (Vercel); mobile via Expo Go link / EAS Update and an Android preview APK.
2. `docs/demo/script.md`: a 10-minute walkthrough with three phones/browsers (tourist, driver, dispatcher) plus admin/LGU screens.
3. One-click "Reset demo data" for admin.
4. 3-minute screen-recorded video for sharing.

**TC**
- TC-D-13-01 [field] Given the script, when run by someone other than the builder, then it completes without help.
- TC-D-13-02 [manual] Given a reset, then the demo returns to the starting state in < 1 minute.

---

## Track B — Business (in parallel, never blocks Track D)

| ID | Task | When | Unblocks | Status |
| --- | --- | --- | --- | --- |
| B-01 | Interview tourists, drivers, resort owners (use the demo in weeks 2–3) | Wk 1–3 | Validation | Todo |
| B-02 | ~~TODA agreement~~ → sign up 15–20 independent drivers with a Kadao contract (L-10) | Wk 3 → Jan | Pilot | Todo |
| B-03 | ~~TODA fare table~~; LGU approval and pilot memorandum (Q3, Q6, Q11) | Jan | Pilot | Todo |
| B-04 | Driver terms, tourist terms, privacy notice reviewed by a lawyer (Q9, Q10) | Jan | Pilot | Todo |
| B-05 | Payment aggregator account (GCash / Maya) and sandbox (Q8) | Dec → Jan | P1-05 | Todo |
| B-06 | Pick 3 spots, 2–3 resorts; verify emergency numbers (Q12) | Jan | Pilot | Todo |
| B-07 | Insurance answer from LGU / TODA / insurer (Q7) | Jan | Pilot | Todo |

**AC for Track B:** each task closes its open questions in [open-questions.md](../product/open-questions.md) with source and date.

## Phase 0 exit = demo done

- [ ] D-01 → D-13 done, all **[auto]** TCs green in CI
- [ ] Demo shown to TODA officers (B-02 started)
- [ ] Feedback from the demo logged as changes to Phase 1 tasks
