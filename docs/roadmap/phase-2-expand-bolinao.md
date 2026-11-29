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
| P2-12 | Restaurants: listing, menus and the restaurant account | Gate 1 | **Done early (web, demo)**: owner console `/restaurant`, public `/restaurants`, admin Restaurants tab. Mobile screens Todo |
| P2-13 | Restaurant pre-orders: pax, dishes, full payment, no-shows | P2-12, Q18 | Todo |
| P2-14 | Restaurant refund claims with photo proof and escalation | P2-13, P1-15 | Todo |
| P2-15 | Restaurant payouts and statements | P2-13, P1-16 | Todo |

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

## Restaurants (P2-12 to P2-15)

Tourists book a table and pre-order from a restaurant's menu, paying the **whole order plus a flat Kadao booking fee** online. Unlike rides (where only the fee is online and the fare is cash), Kadao collects the meal price and owes it to the restaurant, so this needs restaurant payouts and a legal check of holding that money (Q18).

Decisions (2026-11-29):
- A no-show after the restaurant started cooking is **kept by the restaurant** (the meal is paid).
- Kadao earns a **flat booking fee per order** (a commission can be added later, like P2-11).
- A declined refund claim can be **escalated to the Kadao admin**, whose decision is final.
- Built in phases, one PR each: P2-12, P2-13, P2-14, P2-15.

Order states:

```
pending_payment ─pay─► requested ─restaurant accepts─► confirmed ─starts cooking─► preparing ─► served
      │                   ├─ restaurant declines ─► declined (full refund to wallet)          └─► no_show (restaurant keeps the meal)
      │                   ├─ no answer in time ─► expired (full refund to wallet)
      │                   └─ customer cancels ─► cancelled (full refund to wallet)
      └─ not paid in time ─► unpaid_expired
confirmed ─ customer cancels before cooking ─► cancelled (full refund to wallet)
```

Money per order (centavos): `itemsTotal` (menu prices × quantities, snapshotted at order time) + `bookingFee` (flat, from settings) = `total`. The restaurant earns `itemsTotal` when the order is `served` or `no_show`; Kadao earns `bookingFee`. Refunds after serving come out of the restaurant's earnings, never out of Kadao's fee unless the admin decides so on escalation.

## P2-12 Restaurants: listing, menus and the restaurant account

**AC**
1. New role `restaurant` (web): the owner manages the restaurant profile (name, description, address, map pin, opening hours, photos, pre-orders on/off) and its menu.
2. Menu items: name, description, category (e.g. mains, drinks), price (centavos), photo, available on/off, optional "good for N". Price changes apply only to future orders.
3. Tourists browse restaurants and menus on the public site and in the tourist area. Only restaurants the admin approved (business permit on file, like resorts) are listed.
4. Admin approves, suspends and edits restaurants (Restaurants tab).

**TC**
- TC-P2-12-01 [auto] Given an unapproved restaurant, when tourists browse, then it is not listed.
- TC-P2-12-02 [auto] Given an item marked unavailable, then it cannot be ordered.
- TC-P2-12-03 [auto] Given a restaurant owner, when editing another restaurant's menu, then it is denied.

**Status (2026-11-29).** Web and backend done (`convex/restaurants.ts`, rules in `packages/core/src/restaurants.ts`; tests `restaurants.test.ts` and core `restaurants.test.ts`). Demo: `restaurant` login owns Kadao's sample listing Kubo sa Dagat; Lighthouse Grill is listed without an owner; Lola's Carinderia waits for approval. Not yet in the mobile app.

## P2-13 Restaurant pre-orders: pax, dishes, full payment, no-shows

**AC**
1. Tourist picks date, time (within opening hours and at least a lead time ahead), number of people (pax), dishes and quantities, and a note; sees items total + booking fee = total before paying (GCash, Maya or credit).
2. The restaurant is notified and accepts or declines (with a reason) within a time limit; unanswered requests expire and are refunded in full to the wallet.
3. The customer can cancel for a full refund to the wallet until the restaurant marks the order **preparing**; after that, cancelling is refused.
4. The restaurant marks **served** or **no-show**. A no-show after preparing keeps the meal paid (the restaurant earns it); Kadao keeps the booking fee.
5. Receipts: customer and restaurant see an itemised Kadao receipt. It is not the restaurant's official BIR receipt, which the restaurant still issues.
6. Sales (`/admin/sales`) count restaurant orders separately: meal value owed to restaurants is not Kadao revenue.

**TC**
- TC-P2-13-01 [auto] Given an order, then total = Σ(price × qty) + booking fee, with prices taken from the menu at order time.
- TC-P2-13-02 [auto] Given a confirmed order not yet preparing, when the customer cancels, then the full total is credited to their wallet.
- TC-P2-13-03 [auto] Given a preparing order, when the customer cancels, then it is refused.
- TC-P2-13-04 [auto] Given a no-show after preparing, then the restaurant earns the items total and nothing is credited.
- TC-P2-13-05 [auto] Given a declined or expired request, then the full total is credited to the wallet.

## P2-14 Restaurant refund claims with photo proof and escalation

**AC**
1. After an order is served, the customer can file one claim per order within a time window: reason (missing item, wrong item, quality, other), amount (≤ items total) and photos (for example their receipt).
2. The restaurant is notified in the app (staff may also call it) and answers, attaching photos or a note as proof:
   - **Refund to wallet**: the amount goes to the customer's Kadao credit at once.
   - **Refund in cash**: sent by hand like P1-15 cash-outs, recorded with a transfer reference.
   - **Refunded in person**: the restaurant already paid it back face to face. The claim closes when the customer confirms, or disputes it (which escalates).
   - **Decline** with a reason.
3. Any refund is deducted from the restaurant's next payout.
4. A declined claim (or one unanswered after the time limit) can be escalated by the customer. It appears on the admin **Disputes** page with both sides' photos; the admin decides (refund to wallet, refund in cash, or close). The decision is final and audited.
5. Photos are private: only the customer, that restaurant and admins can see them.

**TC**
- TC-P2-14-01 [auto] Given a claim above the items total, then it is refused.
- TC-P2-14-02 [auto] Given a claim approved to wallet, then a credit entry and a payout deduction exist and both are audited.
- TC-P2-14-03 [auto] Given "refunded in person", then no money moves in Kadao and the claim closes only when the customer confirms or the time limit passes.
- TC-P2-14-04 [auto] Given a declined claim, when the customer escalates, then it appears in admin Disputes and the restaurant is notified.
- TC-P2-14-05 [auto] Given another customer or restaurant, when reading the claim photos, then it is denied.

## P2-15 Restaurant payouts and statements

**AC**
1. The restaurant sees earned (served and no-show items totals), refunds deducted, paid out and pending, per order.
2. The admin closes a payout period per restaurant and records the transfer reference (manual at first, like driver payouts in P1-16).
3. Totals reconcile to the centavo: Σ earned − Σ refunds = Σ payouts + pending.

**TC**
- TC-P2-15-01 [auto] Given 3 served orders and one wallet refund, then pending = Σ items totals − refund.
- TC-P2-15-02 [manual] Given a closed period, then the statement balances to the centavo.
