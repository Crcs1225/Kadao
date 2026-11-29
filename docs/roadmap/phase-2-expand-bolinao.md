# Phase 2 — Expand in Bolinao

Target: Mar–May 2027 (after Gate 1) · Status: Todo
Goal: grow income beyond rides — tours, guides and resort bookings — and add the features left out of the pilot.

## Task list

| ID | Task | Depends | Status |
| --- | --- | --- | --- |
| P2-01 | Guides: onboarding, certificate verification, profile | Gate 1 | **Done early (web, demo)**: guide dashboard `/guide`, admin Guides tab, daily expiry notice. Mobile app screens still Todo |
| P2-02 | Guide booking, availability, photographer-assistant | P2-01 | **Done early (web, demo)**: availability calendar, rates, requests with itinerary, ratings and replies. Todo: reports and SOS for guided tours, mobile screens |
| P2-03 | Advance bookings with deposit and advance rotation | Gate 1 | Todo |
| P2-04 | Online resort booking and deposits (verified only) | P2-03 | Todo |
| P2-05 | Cancellation fallback: reopen, tourist picks, nearest near pick-up | Gate 1 | Todo |
| P2-06 | Automatic overtime billing | Gate 1 | Todo |
| P2-07 | Motorbike drivers | Q17 | Todo |
| P2-08 | Multiple terminals | Gate 1 | Todo |
| P2-09 | Filipino localization and accessibility pass | P1-01 | Todo |
| P2-10 | Masked calling between tourist and driver | Gate 1 | Todo |
| P2-11 | Resort commission and reporting | P2-04 | Todo |

---

## P2-01 Guides: onboarding, certificate verification, profile

**AC**
1. Guide profile with photo, LGU/tourism certificate (with expiry), services description.
2. Not visible to tourists until admin verifies the certificate.
3. `PILOT_FLAGS.guides` enabled for the tenant.

**TC**
- TC-P2-01-01 [auto] Given an unverified guide, when tourists search, then the guide is not listed.
- TC-P2-01-02 [auto] Given a certificate that expired, then the guide is hidden and notified.

## P2-02 Guide booking, availability, photographer-assistant

**AC**
1. Guide sets availability calendar and prices; photographer-assistant as a separate line or bundled price.
2. Tourist books a verified guide; guide accepts/declines and adds itinerary notes.
3. Ratings, reports and SOS work as for drivers.

**TC**
- TC-P2-02-01 [auto] Given the guide is unavailable on a date, then booking that date is rejected.
- TC-P2-02-02 [auto] Given a bundled price, then checkout shows one line; given separate, two lines.

## P2-03 Advance bookings with deposit and advance rotation

**AC**
1. Booking days ahead; deposit (setting, ~30 %) paid online.
2. Offers go through a separate advance rotation; accepted booking reserved for that driver.
3. Reminders to tourist and driver the day before and 1 h before.
4. Cancellation rules return or keep the deposit as shown at booking.

**TC**
- TC-P2-03-01 [auto] Given total ₱60 and 30 %, then deposit is ₱18. *(core: `quoteRide` advance)*
- TC-P2-03-02 [auto] Given an advance booking, then it is offered from the advance rotation only.
- TC-P2-03-03 [auto] Given tourist cancels > 24 h before (rule example), then deposit becomes credit.

## P2-04 Online resort booking and deposits (verified only)

**AC**
1. Verified resorts accept instant online bookings with deposit; calendar prevents double booking.
2. Pending/unverified stay inquiry-only.
3. Driver pick-up can be attached for any future date (uses P2-03).

**TC**
- TC-P2-04-01 [auto] Given one room left, when two tourists book at once, then exactly one succeeds.
- TC-P2-04-02 [auto] Given a resort's permit lapses, then new online bookings are blocked; existing ones remain.

## P2-05 Cancellation fallback

**AC**
1. Driver cancels → booking reopens to affiliated drivers going to the same destination; they apply.
2. Tourist picks among applicants.
3. If no choice by T minutes before pick-up (setting), nearest driver along the route is assigned.
4. Nearest-driver logic used **only** here.

**TC**
- TC-P2-05-01 [auto] Given 3 applicants, when the tourist picks B, then B is assigned and others notified.
- TC-P2-05-02 [auto] Given no pick at T−15 min, then the nearest eligible driver is assigned.

## P2-06 Automatic overtime billing

**AC**
1. Overtime computed from confirmed trip events and the settings version; shown to both parties at trip end.
2. Disputes go to admin with the event log.

**TC**
- TC-P2-06-01 [auto] Given confirmed end 17:45 with cutoff 17:00, then 1 h is billed.
- TC-P2-06-02 [auto] Given unconfirmed overtime, then nothing is billed.

## P2-07 Motorbike drivers

**AC**
1. Vehicle type on driver profile; separate fare table if TODA/LGU require.
2. Tourist chooses vehicle type; rotation per vehicle type.

**TC**
- TC-P2-07-01 [auto] Given a tricycle booking, then motorbike drivers are never offered.

## P2-08 Multiple terminals

**AC**
1. Each terminal has its own lines; bookings route to the terminal serving the pick-up area.
2. Dispatchers are scoped to their terminal(s).

**TC**
- TC-P2-08-01 [auto] Given a dispatcher for terminal T1, when viewing T2 queue, then it is denied.

## P2-09 Filipino localization and accessibility

**AC**
1. Tourist and driver apps fully in English and Filipino; language switch in settings.
2. Screen reader labels on all actionable elements; contrast AA.

**TC**
- TC-P2-09-01 [auto] Given Filipino locale, then no untranslated keys appear (CI check).

## P2-10 Masked calling

**AC**
1. Tourist and driver call each other via a relay number during an active booking only.

**TC**
- TC-P2-10-01 [auto] Given a completed booking, when calling the relay, then the call is not connected.

## P2-11 Resort commission and reporting

**AC**
1. Commission rate per resort (agreed contract); monthly statement per resort.

**TC**
- TC-P2-11-01 [auto] Given ₱2,000 of completed bookings at 8 %, then the statement shows ₱160.

---

## Gate 2

See [roadmap.md](roadmap.md#gate-2--expand-to-another-town). Record the decision in `docs/roadmap/gate-2-review.md`.
