# Phase 2 — Expand in Bolinao

Target: Mar–May 2027 (after Gate 1) · Status: In progress (several parts built early)
Goal: grow income beyond rides — tours, guides and resort bookings — and add the features left out of the pilot.

## Task list

| ID | Task | Depends | Status |
| --- | --- | --- | --- |
| P2-01 | Guides: onboarding, certificate verification, profile | Gate 1 | **Done early (web, demo)**: guide dashboard `/guide`, admin Guides tab, daily expiry notice. Phone guide home done 2026-12-10; profile, rates and certificate stay on the web |
| P2-02 | Guide booking, availability, photographer-assistant | P2-01 | **Done early (web, demo)**: availability calendar, rates, requests with itinerary, ratings and replies. Mobile (tourist, 2026-12-01): guide directory, profile and request, your guide tours with cancel and rating. Guide-side mobile screens and guide SOS done 2026-12-10 (requests, upcoming tours, open days, earnings). Todo: reports for guided tours |
| P2-03 | Advance bookings with deposit and advance rotation | Gate 1 | **Replaced (2026-12-08)**: every ride is booked ahead (up to 14 days), paid in full and matched to a driver at once |
| P2-04 | Online resort booking and deposits (verified only) | P2-03 | **Partly done early (web, demo)**: request, the place confirms, then the guest pays the place's own deposit % plus Kadao's fee (mock gateway). Decision (2026-11-30): request-then-confirm instead of instant booking until availability is trusted. Cancellation after the deposit waits for Q22 |
| P2-05 | Cancellation fallback: reopen, tourist picks, nearest near pick-up | Gate 1 | Todo |
| P2-06 | Automatic overtime billing | Gate 1 | Todo |
| P2-07 | Motorbike drivers | Q17 | Todo: motorcycles and cars show as "coming soon" |
| P2-08 | Multiple terminals | Gate 1 | **Not needed** since private charters: no terminals |
| P2-09 | Filipino localization and accessibility pass | P1-01 | In progress: Filipino for the driver screens and the tourist booking path in the phone app (2026-12-10). **Open:** other tourist and guide screens, error messages, notifications, the website, the accessibility pass |
| P2-10 | Masked calling between tourist and driver | Gate 1 | Todo |
| P2-11 | Resort commission and reporting | P2-04 | Todo |
| P2-12 | Restaurants: listing, menus and the restaurant account | Gate 1 | **Done early (web, demo)**: owner console `/restaurant`, public `/restaurants`, admin Restaurants tab. Mobile (tourist, 2026-12-01): restaurants, pre-orders, event inquiries with deposit. Owner screens stay on the web |
| P2-13 | Restaurant pre-orders: pax, dishes, full payment (gateway split), no-shows | P2-12, Q18 | **Done early (web, demo, mock gateway)**: tourist pre-order and checkout, restaurant inbox, refunds before cooking, no-show. Real gateway waits for Q18 |
| P2-14 | Restaurant refund claims with photo proof and escalation | P2-13, P1-15 | Built 2026-12-01 (demo gateway; deductions are taken from payouts with P2-15) |
| P2-15 | Restaurant payouts and statements | P2-13, P1-16 | Built 2026-12-01 on the demo gateway: statements, payout account, admin payouts and pause. 2026-12-06: statements use running totals kept on each payout (reads stay small); changing the payout account holds payouts 48 hours and notifies the owner and admins. Open: payout schedule, real gateway sends, withholding tax (Q18) |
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
2. Pending/unverified take bookings too (changed 2026-12-17); only the badge and ranking differ.
3. Driver pick-up can be attached for any future date (uses P2-03).

**TC**
- TC-P2-04-01 [auto] Given one room left, when two tourists book at once, then exactly one succeeds.
- TC-P2-04-02 [auto] Given a resort's permit lapses, then the Verified badge goes; bookings go on (changed 2026-12-17).
- TC-P2-04-03 [auto] Given a paid deposit, then it is held until the place marks the stay completed (or 2 days after check-out), so an admin-approved refund (Q22) can still go back to the guest; it is never released before check-out.
- TC-P2-04-04 [auto] Given the place's owner account is suspended, then the guest cannot pay the deposit.
- TC-P2-04-05 [auto] Given a paid deposit, when the guest asks for a refund with a reason, then only the admin can approve (whole charge back to the original method, credit back as credit, stay cancelled) or reject (deposit stays held, stay goes ahead); while the request is open the stay cannot be completed and the deposit is not released.
- TC-P2-04-06 [auto] Given an open stay refund request, when the admin approves part of the deposit, then that part goes back to the guest's method, the rest is released to the place, Kadao keeps its fee and the stay is cancelled; none or all of the deposit is refused as a partial amount.
- TC-P2-04-07 [auto] Given a room with 2 units and 1 booked night, when the owner closes 2 units that night, then it is refused; closed nights cannot be booked until reopened.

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

Tourists book a table and pre-order from a restaurant's menu, paying the **whole order plus a flat Kadao booking fee** online. Unlike rides (where only the fee is online and the fare is cash), the meal price is paid online too, so this needs a way to get that money to the restaurant, and refunds that work across both.

Decisions (2026-11-29):
- A no-show after the restaurant started cooking is **kept by the restaurant** (the meal is paid).
- Kadao earns a **flat booking fee per order** (a commission can be added later, like P2-11).
- A declined refund claim can be **escalated to the Kadao admin**, whose decision is final.
- **Kadao never holds the meal money.** Payments go through the payment gateway's marketplace (split) payments: the meal goes to the restaurant's sub-account, the booking fee to Kadao. See "Money flow" below and Q18.
- **Refunds go back to the customer's original payment method** through the gateway, funded from the restaurant's share. Kadao credit stays for Kadao's own fees.
- Built in phases, one PR each: P2-12, P2-13, P2-14, P2-15.

Order states:

```
pending_payment ─pay─► requested ─accepts─► confirmed ─► preparing ─► cooking ─► ready ─(delivery: ► out_for_delivery)─► served
      │                   │                    └── customer can cancel (full refund) ──┘   └── cooking on: no cancel; no_show keeps the meal paid
      │                   ├─ restaurant declines ─► declined (full refund)
      │                   ├─ no answer in time ─► expired (full refund)
      │                   └─ customer cancels ─► cancelled (full refund)
      └─ not paid in time ─► unpaid_expired
confirmed ─ customer cancels before cooking ─► cancelled (full refund)
```

"Full refund" = items total and booking fee, back to the original payment method (GCash, Maya, card…).

Money per order (centavos): `itemsTotal` (menu prices × quantities, snapshotted at order time) + `bookingFee` (flat, from settings) = `total`. The restaurant earns `itemsTotal` when the order is `served` or `no_show`; Kadao earns `bookingFee`. Refunds after serving come out of the restaurant's share, never out of Kadao's fee unless the admin decides so on escalation.

### Money flow (gateway split payments)

Restaurants do **not** need their own gateway account. Only Kadao has the gateway account (PayMongo or Xendit, Q18) and the one integration.

1. **Onboarding.** When the admin approves a restaurant for pre-orders, Kadao creates a **sub-account** for it under Kadao's gateway account. The restaurant gives, once: business permit, DTI or SEC registration, BIR Form 2303, an owner ID, and its **payout account**: GCash, Maya, a digital bank (GoTyme, Maya Bank, CIMB…) or a traditional bank (BDO, BPI, Landbank…). The gateway does the identity check (KYC). The restaurant never logs in to the gateway.
2. **Payment.** The customer pays the total through Kadao's checkout. The gateway **splits** it: `itemsTotal` to the restaurant's sub-account, `bookingFee` to Kadao.
3. **Hold until served (preferred).** The restaurant's share stays held by the gateway until the order is `served` or `no_show`, so a cancellation before cooking is a simple refund of the held money. If the gateway cannot hold, the share settles at once and refunds are recovered from the next payout (step 5).
4. **Payout.** The gateway sends the restaurant's released money to its payout account on a schedule (daily or weekly), through InstaPay or PESONet. Refunds and deductions are taken out first.
5. **Refunds.** Kadao tells the gateway (API) to refund the customer's original payment method:
   - before serving: from the held share (full refund, fee included);
   - after serving, approved claim: from the restaurant's held or next settlement; if already paid out, Kadao may pay the customer first and deduct it from the restaurant's next payout. The restaurant agreement must allow this deduction.
   - "Refunded in person": no money moves in Kadao.
6. **Kadao credit** (in-app wallet) pays only Kadao's booking fee, as for rides. Meal money is never turned into Kadao credit, so the wallet does not become stored meal value (e-money concern, Q18).

Fallbacks if no gateway offers sub-accounts for small restaurants:
- **A. Kadao collects everything and pays restaurants by hand** (like P1-15 cash-outs). Simplest to build, but Kadao then holds merchant money, which likely needs BSP registration as an operator of payment system: only with the lawyer's approval.
- **B. Meal paid at the restaurant**, only the booking fee online (like rides). No licence issue; no no-show protection for restaurants.

Questions for PayMongo and Xendit (record answers under Q18):
- Sub-accounts for small restaurants (sole proprietors, not only corporations)? Which documents?
- Payouts to GCash and Maya, or only to bank accounts? Schedule?
- Can a sub-account's share be held until a later event (served) and refunded from it?
- Fees per payment, per payout and per refund; refund time to the customer.
- Withholding under BIR RR 16-2023: who is the withholding agent when the gateway pays out?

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
1. **Payment onboarding:** before a restaurant can take pre-orders, its owner submits the documents and payout account listed in "Money flow" (step 1); the admin checks them and Kadao creates the gateway sub-account. Until then the restaurant is listed (menu only) but cannot be pre-ordered. Account numbers are shown masked, except to the owner and admins.
2. Tourist picks date, time (within opening hours and at least a lead time ahead), number of people (pax), dishes and quantities, and a note; sees items total + booking fee = total before paying. The total is paid through the gateway (GCash, Maya, card…) with the split described in "Money flow"; Kadao credit can pay the booking fee only.
3. The restaurant is notified and accepts or declines (with a reason) within a time limit; unanswered requests expire. Both are refunded in full to the original payment method.
4. The kitchen moves the order through phases the customer sees live, like a food delivery app: **preparing → cooking → ready** (→ **out for delivery** for delivery), with a notification at each step. The customer can cancel for a full refund to the original payment method while the order is confirmed or preparing; once **cooking** starts, cancelling is refused because the food is being made. At **ready** the customer can come any time. The customer sees and accepts this rule (and the no-show rule) at checkout.
5. The restaurant marks **served** (picked up / delivered) once the order is ready, or **no-show** once cooking started. A no-show keeps the meal paid: the restaurant's share is released to it; Kadao keeps the booking fee.
5a. Delivery uses the restaurant's own riders only: going out for delivery needs an active rider, and the rider gets a private link (no Kadao account) that shares the phone's GPS with the customer until the order is delivered; the link then stops working. A delivery is closed as delivered, or as a no-show if the rider could not hand it over, only after it went out.
5b. Nothing is held forever: 12 hours after the visit, an order the restaurant never closed is settled automatically: never cooked → full refund; cooked → released to the restaurant as served.
6. Receipts: customer and restaurant see an itemised Kadao receipt. The restaurant issues its own BIR invoice for the food; Kadao invoices only its booking fee.
7. Sales (`/admin/sales`) count restaurant orders separately: meal value belongs to restaurants and is not Kadao revenue.
8. Until a gateway is signed, the demo uses a mock gateway (as ride checkout does today), with the same split, hold, release and refund steps.

**TC**
- TC-P2-13-01 [auto] Given an order, then total = Σ(price × qty) + booking fee, with prices taken from the menu at order time.
- TC-P2-13-02 [auto] Given a confirmed or preparing order (not yet cooking), when the customer cancels, then a full refund (items total + fee) to the original payment method is requested from the gateway and nothing is released to the restaurant.
- TC-P2-13-03 [auto] Given a cooking (or later) order, when the customer cancels, then it is refused.
- TC-P2-13-04 [auto] Given a no-show once cooking started, then the restaurant's share is released and nothing is refunded.
- TC-P2-13-07 [auto] Given an order, when the kitchen advances it, then it moves preparing → cooking → ready (→ out for delivery) in order, the customer is notified at each step, and served needs ready.
- TC-P2-13-05 [auto] Given a declined or expired request, then a full refund to the original payment method is requested.
- TC-P2-13-06 [auto] Given a restaurant without a payout sub-account, when a tourist tries to pre-order, then it is refused.
- TC-P2-13-07 [auto] Given Kadao credit, when paying a pre-order, then credit covers at most the booking fee.
- TC-P2-13-08 [auto] Given an order, then the kitchen can mark it "cooking" only from 3 hours before the visit (until then the customer can still cancel for a full refund), and "no-show" only from 30 minutes after the visit time.
- TC-P2-13-09 [auto] Given a restaurant that is pending or hidden, then no pre-order can be created there.
- TC-P2-13-10 [auto] Given weekly opening hours, when a pre-order is for a closed day or a time outside the hours, then it is refused.
- TC-P2-13-11 [auto] Given a delivery order, when the customer drops a map pin, then the pin must be in the Philippines and the restaurant and rider can open it in Maps.
- TC-P2-13-12 [auto] Given an accepted event with a deposit, when the customer pays it, then the deposit plus Kadao's fee is charged and held; it is released when the place marks the event done, and refunded in full if the place cancels.

## P2-14 Restaurant refund claims with photo proof and escalation

**AC**
1. After an order is served, the customer can file one claim per order within a time window: reason (missing item, wrong item, quality, other), amount (≤ items total) and photos (for example their receipt).
2. The restaurant is notified in the app (staff may also call it) and answers, attaching photos or a note as proof:
   - **Refund**: the amount goes back to the customer's original payment method through the gateway, from the restaurant's held share or next settlement.
   - **Refunded in person**: the restaurant already paid it back face to face. The claim closes when the customer confirms, or disputes it (which escalates).
   - **Decline** with a reason.
3. If the restaurant's money was already paid out, Kadao may refund the customer first and deduct the amount from the restaurant's next payout (restaurant agreement).
4. A declined claim (or one unanswered after the time limit) can be escalated by the customer **within `restaurants.claimEscalateHours` (default 168 h, 24–720)** of the decline or of the answer deadline (added 2026-12-06; later it is refused with `claim_escalation_closed`). It appears on the admin **Disputes** page with both sides' photos; the admin decides (refund, or close). The decision is final and audited.
5. Photos are private: only the customer, that restaurant and admins can see them. They are deleted **one year after the claim ended** by a daily job (`purgeOldClaimPhotos`); open and escalated claims are never cleaned; the claim and money records stay (decided 2026-12-06).

**TC**
- TC-P2-14-01 [auto] Given a claim above the items total, then it is refused.
- TC-P2-14-02 [auto] Given an approved claim, then a gateway refund to the original payment method and a deduction from the restaurant's share or next payout exist, and both are audited.
- TC-P2-14-03 [auto] Given "refunded in person", then no money moves in Kadao and the claim closes only when the customer confirms or the time limit passes.
- TC-P2-14-04 [auto] Given a declined claim, when the customer escalates, then it appears in admin Disputes and the restaurant is notified.
- TC-P2-14-05 [auto] Given another customer or restaurant, when reading the claim photos, then it is denied.

## P2-15 Restaurant payouts and statements

**AC**
1. The gateway pays each restaurant's released money to its payout account (GCash, Maya or bank) on the agreed schedule; refunds and deductions are taken out first.
2. The restaurant sees, per order and per payout: earned (served and no-show items totals), refunds and deductions, held, paid out (with the gateway's payout reference) and pending.
3. The admin sees the same for every restaurant, reconciles it with the gateway's settlement reports, and can pause a restaurant's payouts during an open dispute.
4. Withholding tax on payouts (BIR RR 16-2023) is applied as the tax adviser and gateway decide (Q18).
5. Totals reconcile to the centavo: Σ earned − Σ refunds and deductions = Σ paid out + held + pending.

**TC**
- TC-P2-15-01 [auto] Given 3 served orders and one approved refund, then pending = Σ items totals − refund.
- TC-P2-15-02 [manual] Given a payout period, then the statement balances to the centavo against the gateway's settlement report.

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

