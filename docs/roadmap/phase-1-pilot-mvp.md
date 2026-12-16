# Phase 1 — Pilot MVP

Target: hardening **Jan 2027** (4 weeks, while approvals land) · pilot **Feb 2027** (one month) · Status: In progress (mostly built early)
Scope: 15–20 drivers under contract with Kadao, 3 tourist spots, 2–3 verified resorts.
Goal: find what breaks before building more.

**Builds on the demo.** Most tasks below already have a first slice from [Phase 0](phase-0-demo-mvp.md) (`D-nn`). Phase 1 replaces the demo's mocks with the real thing: payments, SMS OTP, signed QR, document verification, offline sync, refunds, payouts, store release. Go-live still needs the TODA agreement, LGU approval, terms and insurance (business track `B-02`–`B-07`).

**Out of scope (on purpose):** guides, advance bookings, motorbike drivers, automatic overtime billing, nearest-driver dispatch. A cancelled booking goes to the next driver in rotation; overtime is confirmed in the app and charged in cash.

> **Read this with the private-charter decision (2026-12-07).** There is no TODA partnership, terminal or cash fare. Where a task below says TODA, terminal QR, fare table or "booking fee only", the [dispatch engine](../architecture/dispatch-engine.md) and [business model](../product/business-model.md) describe what was built instead. Statuses were checked against the code on 2026-12-10.

## Task list

| ID | Task | Pilot week | Depends | Status |
| --- | --- | --- | --- | --- |
| P1-01 | App shell, sign-in, role routing, i18n base | Pre | D-02 | In progress: role routing, access rules and the Filipino switch are done. **Open:** people who sign up on the website (Clerk) cannot sign in to the phone app (R-16) |
| P1-02 | Driver onboarding and document verification | Pre | P1-01 | In progress: sign-up details, admin approval, expiry dates with reminders, no offers once expired. **Open:** uploading the documents |
| P1-03 | Terminal QR check-in and duty status | 1–2 | P1-02 | Replaced (2026-12-09): drivers tap **Go online**; no terminal or QR |
| P1-04 | Versioned fare tables and tenant settings (admin) | Pre | D-01 | Done, changed: the Super Admin publishes ride rates and fees; settings are versioned |
| P1-05 | Ride booking, quote and booking-fee payment | 1–2 | P1-04, B-05 | Done, with QR payments an admin confirms. **Open:** payment gateway (C-08) |
| P1-06 | Rotation queue and offer engine (worker) | 1–2 | P1-03, P1-05 | Done |
| P1-07 | Driver offer screen (30 s accept / decline) | 1–2 | P1-06 | Built. **Open:** sound, push and 3G timing on a real phone |
| P1-08 | Assisted mode: dispatcher console | 1–2 | P1-06 | Done |
| P1-09 | Trip run: start/end by code, offline sync | 1–2 | P1-07 | Built 2026-12-11: start and end by trip code also without signal, sent when signal returns ([offline](../architecture/offline.md)). **Open:** the field test TC-P1-09-04 |
| P1-10 | Cancellations and no-shows (pilot rules) | 1–2 | P1-06 | Done, web and phone app |
| P1-11 | Ratings, reviews and rebook favorite driver | 1–2 | P1-09 | Done: ratings, and asking for a driver you rode with before |
| P1-12 | Simple tour packages and overtime confirmation | 3–4 | P1-06 | Done, web and phone app |
| P1-13 | Resort listings, tiers, booking requests, pick-up | 3–4 | P1-05 | Done |
| P1-14 | Safety: SOS, trip share, reports, incidents, suspension | 3–4 (SOS pre) | P1-09 | In progress: SOS, reports with admin replies, suspension by an admin. **Open:** a live trip link for a family member (R-19). SOS is kept and sent when signal returns (2026-12-11) |
| P1-15 | Credits and cash refund requests (accountant) | 1–2 | P1-05 | Done: cash-outs by web and phone, sent by hand and recorded |
| P1-16 | Driver earnings and fee-share payouts | 3–4 | P1-09 | Done (2026-12-09) |
| P1-17 | Audit log views and LGU viewer dashboard | 3–4 | D-01 | Done, except before/after details on fee and settings versions |
| P1-18 | Pilot metrics and weekly report | 1–4 | P1-06 | Done (2026-12-10): Admin → Weekly Report |
| P1-19 | Launch readiness: pen test, store release, training | Pre | all | In progress: internal security review done 2026-12-10. **Open:** external pen test, store release, training, restore drill |

---

## P1-01 App shell, sign-in, role routing, i18n base

**AC**
1. Mobile: sign-in opens the home of the active role (`/tourist`, `/driver`, `/guide`); role picker removed from production builds.
2. Web: middleware redirects each role to its console section; other sections return 403.
3. Tourist-facing strings go through an i18n helper (English shipped; Filipino keys prepared).

**TC**
- TC-P1-01-01 [auto] Given a signed-in driver, when the app opens, then the driver home shows.
- TC-P1-01-02 [auto] Given an LGU viewer, when visiting `/admin`, then the response is 403.
- TC-P1-01-03 [auto] Given a signed-out user, when visiting any console page, then they are redirected to sign-in.

## P1-02 Driver onboarding and document verification

**AC**
1. Driver uploads license, OR/CR, franchise, TODA membership and a photo; each with expiry where applicable.
2. Driver status `pending` until both TODA approval and admin verification are recorded.
3. Pending, rejected, suspended or expired-document drivers never receive offers.
4. Documents stored privately; only admin (and LGU viewer if agreed) can view.

**TC**
- TC-P1-02-01 [auto] Given a driver with TODA approval but no admin verification, when an offer is created, then they are not a candidate.
- TC-P1-02-02 [auto] Given an approved driver whose license expired yesterday, then they are not a candidate and see "Renew license".
- TC-P1-02-03 [auto] Given another driver's session, when requesting a document URL of driver X, then it is denied.
- TC-P1-02-04 [manual] Given a rejection, then the driver sees the reason and can re-upload.

## P1-03 Terminal QR check-in and duty status

**AC**
1. Driver scans the terminal QR to check in; joins the back of the ride line.
2. Dispatcher can check in a driver manually (assisted mode).
3. Driver sees queue position and remaining free skips; can go off duty (leaves line).
4. QR codes are signed per terminal; a photo of the QR from another day/terminal fails.

**TC**
- TC-P1-03-01 [auto] Given line [A, B], when C checks in, then line is [A, B, C].
- TC-P1-03-02 [auto] Given A already in line, when A scans again, then line is unchanged.
- TC-P1-03-03 [auto] Given an expired/foreign terminal QR, when scanned, then check-in is rejected.
- TC-P1-03-04 [field] Given 15 drivers checking in at shift start, then all succeed within 5 minutes on terminal signal.

## P1-04 Versioned fare tables and tenant settings (admin)

**AC**
1. Admin creates a draft fare table version, enters LGU approval ref and effective date to approve it.
2. Approved versions are read-only; changes require a new version.
3. Same for settings (booking fee, driver share, accept window, free skips, cutoff, overtime rate).
4. Every booking stores the versions used for its quote.

**TC**
- TC-P1-04-01 [auto] Given v1 effective 2027-01-01 and v2 effective 2027-05-15, when quoting on 2027-05-10, then v1 is used. *(core: `fareTableInForce`)*
- TC-P1-04-02 [auto] Given a draft with no approval ref, then it is never used for quotes.
- TC-P1-04-03 [auto] Given an approved version, when admin edits an entry, then it is rejected.
- TC-P1-04-04 [auto] Given approval of a new version, then an audit entry records before/after.

## P1-05 Ride booking, quote and booking-fee payment

**AC**
1. Tourist picks pick-up and destination; sees TODA fare (cash), booking fee (online) and total before paying.
2. Booking fee paid via GCash/Maya hosted checkout; credit can cover it.
3. Server recomputes the quote; client amounts are ignored.
4. Booking moves to `offering` only after payment confirmed by webhook.
5. Same-day and next-day bookings allowed; further ahead is blocked (advance = Phase 2).

**TC**
- TC-P1-05-01 [auto] Given fare ₱50 and fee ₱10, when quoting, then fare ₱50, fee ₱10, total ₱60, split driver ₱55 / platform ₱5.
- TC-P1-05-02 [auto] Given a client request claiming fee ₱1, then the server charges ₱10.
- TC-P1-05-03 [auto] Given a duplicated webhook, then the booking is moved to `offering` once.
- TC-P1-05-04 [auto] Given ₱10 credit, when booking, then no provider checkout opens and a `debit_checkout` entry is written.
- TC-P1-05-05 [auto] Given a pick-up date 3 days ahead, then booking is rejected with "Advance booking not yet available".
- TC-P1-05-06 [field] Given a tourist on 3G, then booking to payment confirmation takes < 2 minutes.

## P1-06 Rotation queue and offer engine (worker)

**AC**
1. Offers go to the next eligible driver in the ride rotation (tours use their own rotation).
2. One active offer per booking and per driver; `expires_at` = now + accept window, server-owned.
3. Decline/timeout: driver keeps place while free skips remain, else moves to back; booking goes to next candidate.
4. Accept takes the driver out of the line; late accepts rejected.
5. If no driver accepts after `maxOfferRounds`, booking is cancelled and the fee goes back to the original payment method (credit part as credit). *(Changed 2026-12-06: before, it always became credit. See dispatch-engine rule 12.)*
6. Skips reset daily at 00:00 tenant time.

**TC**
- TC-P1-06-01 [auto] Given line [A, B, C], when a booking is offered, then A receives it.
- TC-P1-06-02 [auto] Given A has a free skip, when A declines, then line stays [A, B, C], A's skips used +1, B receives the offer.
- TC-P1-06-03 [auto] Given A has no free skips, when A declines, then line becomes [B, C, A].
- TC-P1-06-04 [auto] Given an offer to A, when 30 s pass with no response, then it is treated as a decline and B receives it.
- TC-P1-06-05 [auto] Given A accepts at 30.5 s, then the API returns `offer_expired` and A is not assigned.
- TC-P1-06-06 [auto] Given two bookings at once and line [A, B], then A and B each get one offer (never both to A).
- TC-P1-06-07 [auto] Given everyone declines for 2 full rounds, then the booking is `cancelled` and the tourist gets fee credit.
- TC-P1-06-08 [auto] Given a tour booking, then it is offered from the tour rotation, not the ride line.
- TC-P1-06-09 [auto] Given the day changes, then all skip counters reset.

## P1-07 Driver offer screen (30 s accept / decline)

**AC**
1. Offer shows pick-up, destination, fare, fee share and a countdown from server `expires_at`.
2. Sound + vibration + push when the app is backgrounded.
3. Large Accept / Decline buttons; remaining skips visible.
4. Text-only, works on low-end Android, readable in sunlight.

**TC**
- TC-P1-07-01 [auto] Given an offer with 30 s left on the server, when the device clock is 2 min off, then the countdown still shows ~30 s.
- TC-P1-07-02 [manual] Given the app backgrounded, when an offer arrives, then the phone rings/vibrates within 3 s.
- TC-P1-07-03 [field] Given 10 drivers, then p95 offer display latency < 3 s on 3G.

## P1-08 Assisted mode: dispatcher console

**AC**
1. Live queue view: checked-in, on trip, off duty, current offer per driver.
2. Dispatcher can check drivers in/out and accept an offer on a driver's behalf (call/SMS).
3. Assisted accepts record the dispatcher and are reported separately.
4. Dispatcher cannot edit fares, fees or settings.

**TC**
- TC-P1-08-01 [auto] Given an active offer to driver A (no smartphone), when the dispatcher accepts for A, then the booking is assigned to A with `accepted_by_dispatcher_id`.
- TC-P1-08-02 [auto] Given a dispatcher session, when calling the settings update API, then it is denied.
- TC-P1-08-03 [manual] Given the queue changes, then the dispatcher view updates within 3 s without reload.

## P1-09 Trip run: start/end by code, offline sync

**AC**
1. On accept both phones cache itinerary, amounts, counterpart details and signed trip payload.
2. Trip starts and ends by scanning the tourist's QR or typing the trip code — works offline.
3. Tourist pays fare in cash; driver confirms "fare received".
4. Events queue locally and sync when online, idempotently.

**TC**
- TC-P1-09-01 [auto] Given airplane mode after acceptance, when the driver scans the valid QR, then the trip starts and a `trip_started` event is queued.
- TC-P1-09-02 [auto] Given a QR from another booking, then start is rejected.
- TC-P1-09-03 [auto] Given the same event synced twice, then it is stored once.
- TC-P1-09-04 [field] Given a no-signal pilot spot, then the trip ends there and syncs within 1 min of returning to signal.

## P1-10 Cancellations and no-shows (pilot rules)

**AC**
1. Tourist cancel before driver accepts: full fee credit. After accept: per rules agreed with TODA (Q15), shown at booking.
2. Driver cancel: booking re-offered to the next driver in rotation; cancellation counted against the driver.
3. Tourist no-show after the waiting period: driver marks no-show with location; fee kept per rules.
4. Driver no-show: tourist reports; counts toward suspension threshold.

**TC**
- TC-P1-10-01 [auto] Given a booking in `offering`, when the tourist cancels, then the fee is credited and outstanding offers withdrawn.
- TC-P1-10-02 [auto] Given driver A accepted, when A cancels, then the next driver in rotation is offered and A's cancel count +1.
- TC-P1-10-03 [auto] Given 3 driver cancels in 7 days (threshold setting), then admin is alerted.
- TC-P1-10-04 [auto] Given the driver marks no-show before the waiting period ends, then it is rejected.

## P1-11 Ratings, reviews and rebook favorite

**AC**
1. Only completed bookings can be rated/reviewed, once each.
2. Tourist can rebook a past driver: the offer goes to that driver first if checked in; otherwise normal rotation (rotation fairness preserved, setting agreed with TODA).
3. Driver sees own average rating.

**TC**
- TC-P1-11-01 [auto] Given a cancelled booking, when reviewing, then it is rejected.
- TC-P1-11-02 [auto] Given a completed booking already reviewed, when reviewing again, then it is rejected.
- TC-P1-11-03 [auto] Given rebook of driver A who is off duty, then the booking goes to normal rotation and the tourist is told.

## P1-12 Simple tour packages and overtime confirmation

**AC**
1. Admin defines fixed packages per route (spots, order, price, cutoff) agreed with TODA.
2. Tourist sees package price (cash to driver), tour service fee (online), cutoff and overtime rules before paying.
3. Driver is exclusive for the booking; picking up others needs tourist consent in app.
4. "One more stop" / past-cutoff time is confirmed by both in app and recorded; charged in cash.

**TC**
- TC-P1-12-01 [auto] Given 61 minutes past cutoff at ₱100/h plus ₱50 return fee, then overtime is ₱250. *(core: `overtimeCharge`)*
- TC-P1-12-02 [auto] Given overtime requested by the driver, when the tourist has not confirmed, then it is not recorded.
- TC-P1-12-03 [manual] Given a tour checkout, then cutoff time and overtime rate are visible before payment.

## P1-13 Resort listings, tiers, booking requests, pick-up

**AC**
1. Resort owner manages listing, rooms, rates, photos, house rules and uploads the business permit.
2. Tier computed from admin-verified permit: verified / pending (in process or lapsed) / unverified, shown as a label.
3. Ranking: tier first, then rating.
4. Pilot: tourists send **booking requests** to verified resorts; resorts confirm; pending/unverified = inquiry only (until 2026-12-17: now bookable).
5. A resort can attach a driver pick-up to a confirmed booking (same/next day in pilot).
6. Permit expiry reminders at 30/7/1 days; on expiry the tier drops automatically.

**TC**
- TC-P1-13-01 [auto] Given permit on file expiring 2027-06-01, when checked 2027-05-20, then tier is verified; on 2027-06-02, pending. *(core: `verificationTier`)*
- TC-P1-13-02 [auto] Given an unverified resort, when the tourist tries to book online, then only "Send inquiry" is available.
- TC-P1-13-03 [auto] Given a resort owner, when trying to set their own tier, then it is denied.
- TC-P1-13-04 [auto] Given a confirmed booking, when the resort requests pick-up, then a ride booking is created and enters rotation at the scheduled time.
- TC-P1-13-05 [auto] Given a permit on file expiring 2027-06-01, then the owner is reminded on 2027-05-02, 2027-05-25 and 2027-05-31 and told on 2027-06-02 that it expired, each once. *(core: `permitNoticeDue`; backend: `resortPermits.remindExpiring`)*
- TC-P1-13-06 [auto] Given a permit the owner uploaded, when the admin accepts it, then it is on file until its expiry date; when rejected, the owner sees the reason.

## P1-14 Safety: SOS, trip share, reports, incidents, suspension

**AC**
1. SOS button during a trip shares live location with emergency contacts and lists local responders/clinics; queues and retries offline.
2. Tourist can share a live trip link with a contact.
3. Report a driver with photos during (with consent) or after a trip.
4. Incident form for tourists and drivers; serious categories auto-suspend the driver pending admin + TODA review.
5. Emergency numbers available offline.

**TC**
- TC-P1-14-01 [auto] Given SOS pressed offline, then the event is queued first and sent within 10 s of connectivity.
- TC-P1-14-02 [auto] Given a "serious" incident about driver A, then A is suspended and removed from all lines immediately.
- TC-P1-14-03 [auto] Given a trip ended, then the shared trip link stops showing location.
- TC-P1-14-04 [manual] Given airplane mode, then the emergency numbers screen opens and numbers are tappable.
- TC-P1-14-05 [auto] Given location tracking, when no trip or SOS is active, then no location is collected.

## P1-15 Credits and cash refund requests (accountant)

**AC**
1. Tourist sees credit balance and history; applies credit to booking fee (and deposit later).
2. Credit only from cancellations, approved refunds, admin promos — no top-ups.
3. Tourist requests a cash refund with a reason; accountant approves/rejects and marks sent with a payment reference to the original account.
4. Accountant sees only refund requests and payment references.
5. Repeated refund requests are flagged for admin.

**TC**
- TC-P1-15-01 [auto] Given ₱10 credit, when a debit of ₱20 is attempted, then it fails with "Insufficient credit". *(core: `append`)*
- TC-P1-15-02 [auto] Given an approved refund marked sent with reference, then a `debit_cash_refund` entry and an audit entry exist.
- TC-P1-15-03 [auto] Given an accountant session, when querying bookings or driver documents, then it is denied.
- TC-P1-15-04 [auto] Given a 3rd refund request in 30 days, then it is flagged.
- TC-P1-15-05 [auto] Given any role, when trying to update or delete a ledger entry, then it is denied.

**Status (2026-11-29).** Staff side done early (manual transfers): the admin **Refunds** page (`/admin/refunds`) lists cash-out requests, customers holding credit and paid bookings that were cancelled, with call / SMS / email links; staff record a manual transfer with its reference (`debit_cash_refund` + audit + notification), answer or decline requests, and export the history. Repeated requests are flagged (3rd in 30 days). Backend in `convex/refunds.ts` (tests `refunds.test.ts`: TC-P1-15-02 and -04). Tourists ask on the web at `/dashboard/cash-out` (credit balance, request form, request history with the transfer reference). Still open: the same screen in the mobile app, the accountant console page, and moving transfers to the payment provider.

## P1-16 Driver earnings and fee-share payouts

**AC**
1. Driver sees per-trip fare (cash), fee share accrued, paid and pending.
2. Admin closes a payout period and records payout references (schedule per Q14).
3. Totals reconcile: Σ fee shares of completed trips = Σ payouts + pending.

**TC**
- TC-P1-16-01 [auto] Given 4 completed trips at ₱5 share, then accrued = ₱20.
- TC-P1-16-02 [auto] Given a closed period, then trips in it cannot be added to another payout.
- TC-P1-16-03 [manual] Given the weekly reconciliation report, then it balances to the centavo.

**Status (2026-11-29).** Groundwork done early: the admin **Sales** page (`/admin/sales`) reports net booking fees, Kadao revenue, the drivers' fee share owed, refunds to credit, a daily trend and every payment (filter, search, CSV), with sales also on the dashboard and Analytics. Rules in `packages/core/src/sales.ts` (tests in `sales.test.ts`), queries in `convex/sales.ts`. Still open: payout periods, payout references and the driver's own earnings view.

**Status (2026-12-09).** Done. Weekly pay periods (Monday to Sunday, Manila; Q14) in `packages/core/src/driverPayouts.ts` (TC-P1-16-01 and the reconciliation in `driverPayouts.test.ts`). Each trip records `finishedAt`; `convex/driverSettlements.ts` splits each driver's pay into paid, due now (finished weeks) and next payday, and `record` pays only the finished weeks with a reference (TC-P1-16-02: a paid trip is never paid again). Drivers set their own GCash, Maya or bank account (`setMyPayoutAccount`); a change holds payouts 48 hours and tells the admins. Admin **Payouts** page: payday list with totals that reconcile (earned = paid + due + next). Driver: **Earnings** screen in the app (`/driver/earnings`) and on the web driver account page. TC-P1-16-03 stays manual.

## P1-17 Audit log views and LGU viewer dashboard

**AC**
1. Audit log for fares, fees, settings, verification, suspensions, role grants, completed-trip changes; admin can filter and export.
2. LGU dashboard (read-only): approved fare versions, resort permit status, incident summary, booking totals by day/type.
3. No personal data beyond what the LGU agreement allows.

**TC**
- TC-P1-17-01 [auto] Given an LGU viewer, when calling any mutation, then it is denied.
- TC-P1-17-02 [auto] Given a completed trip edited by admin, then the audit log shows before/after and actor.
- TC-P1-17-03 [manual] Given the LGU dashboard, then no phone numbers or document images are visible.

**Status (2026-11-29).** Done early on the web: the activity log at `/admin/activity` (filter by area, person, dates; CSV export) and logging of role grants and data-console changes with before/after (`convex/activity.ts`, `convex/data.ts`, tests in `data.test.ts`). Still open: before/after on fare approvals and settings versions, and TC-P1-17-02 once an admin edit of completed trips exists (none yet: completed trips cannot be edited).

## P1-18 Pilot metrics and weekly report

**AC**
1. Dashboard for the five pilot measures (see `roadmap.md` Gate 1).
2. Weekly report exported for TODA meetings.
3. Driver earnings comparison uses TODA-provided baseline.

**TC**
- TC-P1-18-01 [auto] Given seeded offers (8 accepted in window of 10), then acceptance rate shows 80 %.
- TC-P1-18-02 [manual] Given week 1 data, then the report is produced in < 10 minutes.

**Status (2026-12-10).** Done: Admin → **Weekly Report** (`/admin/weekly-report`, `convex/weeklyReport.ts`) shows one pay week (Monday to Sunday) against the Gate 1 targets: offers accepted in the window (TC-P1-18-01 via `pilotMetrics`), completion, rating, returning tourists, complaints confirmed and open serious incidents; plus trips, Kadao revenue, driver earnings per active driver (to compare with the drivers' own baseline, AC3), reports by category and SOS. CSV download and print.

## P1-19 Launch readiness

**AC**
1. External pen test done; high/critical findings fixed.
2. Android build on Play Store (internal → production); iOS on TestFlight/App Store.
3. Drivers, dispatchers and resorts trained; printed one-page guides at the terminal.
4. Support channel (phone/Messenger) staffed during pilot hours; on-call for SEV1.
5. Backup restore tested.

**TC**
- TC-P1-19-01 [manual] Given the pen test report, then no open high/critical issue.
- TC-P1-19-02 [field] Given a full dry run (10 bookings end to end, incl. 1 assisted, 1 offline end, 1 cancel, 1 SOS test), then all succeed.
- TC-P1-19-03 [manual] Given a backup, when restored to staging, then data matches.

---

## Gate 1

See [roadmap.md](roadmap.md#gate-1--continue-to-phase-2-targets-set-with-toda-before-launch). Record the decision and data in `docs/roadmap/gate-1-review.md`.
