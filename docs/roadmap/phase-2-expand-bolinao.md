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
| P2-16 | Kadao Business subscriptions and billing (trial, invoices, pause tools when unpaid) | Q19, Q21 | Todo |
| P2-17 | Kadao Business CRM: customers, history, tags, opt-in promos, reports | P2-16, Q20 | Todo |
| P2-18 | Launch promotions on booking fees and commissions | Gate 1 | Todo |
| P2-19 | Business contracts and onboarding (documents, plan, consent terms) | Q19, Q20 | Todo |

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

---

## Kadao Business (P2-16 to P2-19)

Second income stream next to booking fees: a monthly subscription for restaurants, resorts, hotels and transients that unlocks business tools (CRM). Being listed and taking bookings stays free. Pricing, launch offer, privacy rules and revenue arithmetic: [`docs/product/business-model.md`](../product/business-model.md).

## P2-16 Kadao Business subscriptions and billing

**AC**
1. Each business account has a plan: `free` or `business`, with a price (centavos per month, from dated settings) and, for launch sign-ups, a free period (default 6 months) written in its contract (P2-19).
2. Reminders to the owner 14, 7 and 1 days before the first bill after the free period (in-app, email when available).
3. Monthly invoice per business (Kadao's BIR invoice for its service). The owner pays by GCash, Maya or bank transfer; an admin records the payment reference (manual, like cash-outs). Automatic recurring charges come later.
4. Unpaid after a grace period → only the paid tools pause; the listing and bookings keep working. Paying restores them at once.
5. Admin page: plans, free-period end dates, invoices (paid, due, overdue), payment references, CSV export. Subscription income shows in Sales separately from booking fees.

**TC**
- TC-P2-16-01 [auto] Given a business in its free period, then no invoice is due and the CRM tools work.
- TC-P2-16-02 [auto] Given an invoice unpaid past the grace period, then the CRM tools are paused but the listing and bookings still work.
- TC-P2-16-03 [auto] Given an invoice marked paid with a reference, then the tools work again and the payment is audited.
- TC-P2-16-04 [auto] Given a price change in settings, then existing contracts keep their contracted price until their term ends.

## P2-17 Kadao Business CRM

**AC**
1. Customer list built from the business's own bookings on Kadao: name, contact (only with the tourist's consent, P2-19), number of visits, total spent, last visit.
2. Private tags and notes per customer (for example "repeat guest", "allergic to shellfish"), visible only to that business.
3. Promos and announcements sent through Kadao only to customers who opted in; one-tap opt-out; rate limit per business.
4. Reports: bookings and revenue by day or month, busy days and times, returning vs new customers; CSV export.
5. Available while the plan is `business` and not paused (P2-16).

**TC**
- TC-P2-17-01 [auto] Given a tourist who did not consent, then the business sees their first name only, no contact.
- TC-P2-17-02 [auto] Given a promo, then it reaches only opted-in customers of that business.
- TC-P2-17-03 [auto] Given another business, when reading this business's customers, notes or tags, then it is denied.
- TC-P2-17-04 [auto] Given a paused plan, when using CRM tools, then it is refused with "subscription paused".

## P2-18 Launch promotions on booking fees and commissions

**AC**
1. Dated promotions in settings: a lower booking fee or commission for a period, or for each business's first N bookings.
2. Quotes and receipts show the regular and the promotional amount; Sales reports promotional discounts separately.
3. Promotions are versioned and approved like other settings (no retroactive change to booked orders).

**TC**
- TC-P2-18-01 [auto] Given a promotion active on the booking date, then the quote uses the promotional fee.
- TC-P2-18-02 [auto] Given a business's (N+1)th booking, then the regular fee applies.

## P2-19 Business contracts and onboarding

**AC**
1. Onboarding for restaurants, resorts, hotels and transients: business documents (permit, DTI or SEC, BIR Form 2303), owner ID, chosen plan, and acceptance of the Kadao Business terms (price, free period, data-sharing clause, cancellation).
2. The accepted contract version and date are stored per business and shown to the owner and admins.
3. Tourist side: consent at booking to share their contact with that business ("Share my contact with this restaurant for this booking"), and a separate opt-in for promos.
4. Transients are onboarded only once private rooms may be listed (Q16).

**TC**
- TC-P2-19-01 [auto] Given a business without accepted terms, when activating the `business` plan, then it is refused.
- TC-P2-19-02 [auto] Given a booking without consent, then the business never receives the tourist's contact.

