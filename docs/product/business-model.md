# Business model

Owner: @Marc · Last reviewed: 2026-12-08 · Status: rides decided (private charters, 2026-12-07); business prices to be validated (Q19)

Kadao earns from **bookings** (its part of the booking fee and a commission on ride fares) and from **businesses** (a monthly subscription for business tools). Rides bring tourists into the app; tours, restaurants, resorts and the business subscription add more income. Over time several small, independent streams add up, and the subscription is steady even in the low season.

## Income streams

| # | Stream | Who pays | How much (current or proposed) | Status |
| --- | --- | --- | --- | --- |
| 1 | Ride booking fee (Kadao's part) | Tourist | ₱10 fee on each ride, ₱5 kept by Kadao, ₱5 to the driver | Built, Super Admin sets it |
| 2 | **Commission on ride fares** | Driver (kept from their pay) | A percent of the fare, 0% at launch; never below the gateway's percent | Built, Super Admin sets it |
| 3 | Guide booking fee (decided 2026-12-11) | Tourist | Paid online once the guide accepts; ₱20 by default (`guideFee`). Tour packages and their service fee are retired: their routes are now day rides (stream 1) | Built |
| 4 | Restaurant, stay and event booking fees | Tourist | Flat fee per booking | Built |
| 5 | Commission on resort, hotel and transient bookings | Business | % or flat per confirmed booking, launch discount first | Roadmap P2-11 |
| 6 | **Kadao Business subscription** (CRM and business tools) | Restaurant, resort, hotel, transient | **₱200 / month**, first 6 months free at launch; larger places possibly more (Q19) | New: P2-16, P2-17 |
| 7 | Featured placement / paid listings | Business | Later | Later (Phase 3) |

**Kadao's fee always covers the payment gateway's cost.** A fee schedule is refused when, on any booking from ₱100 to ₱200,000, Kadao's fee on a stay, pre-order, event or guided tour would not cover what the gateway keeps on everything paid online. With a percent gateway fee, each service needs its own percent at least as high.

**Each Kadao fee is the higher of a flat fee and a percent** (decided 2026-12-11) of what is booked: the stay's total, the meals, the event deposit, the guide's price. The Super Admin sets both; the percent is 0 at launch, so only the flat fee applies until it is raised (`serviceFee()` in core `settings.ts`). This keeps the gateway's percent covered on large bookings once a gateway is connected.

Tour prices, meals and room rates are **never** Kadao income: they belong to the driver or the business (for restaurant meals, see "Money flow" in the Phase 2 roadmap). Ride fares belong to the driver, less Kadao's commission.

## Guides: Kadao's fee (decided 2026-12-11)

The tourist pays the guide's price in **cash on the day**, as before. Once the guide accepts, the tourist pays **Kadao's booking fee online** within the town's time to pay (24 hours by default, never past the tour's start), or the tour is cancelled and the guide's day freed. Cancelling 24 hours or more before the tour gives the fee back. Later, it is not refunded and goes to the guide for the day they kept free (100% by default, the setting "Guide's share of a late cancellation"); Kadao pays it out to the guide's own GCash, Maya or bank account through Payouts, like a business. A no-show is kept by Kadao. A guide who cancels always gives it back. The fee is kept two days after the tour, or when the guide completes it.

## Suggested routes (decided 2026-12-11)

Fixed tour packages are no longer sold. Each one is a **suggested route**, booked as the day ride it fits (half-day up to 4 hours, else whole-day) and paid like any ride; the driver gets the stops. Tours booked before keep their terms and stay viewable.

## Partner reliability (decided 2026-12-11)

A resort, restaurant or guide who cancels an accepted booking, leaves a request unanswered, or does not fulfil a paid order gets a **strike**. At **3 strikes in 30 days** (town settings, changeable by the admin) the admins are alerted to review the partner; the admin pages show each partner's count. Every such case is in the Activity log. An admin can **excuse** a strike with a reason (a storm, an LGU closure): it stops counting and the reason is logged. The customer always gets back everything paid online. Drivers keep their own rule (below).

## Rides: private charters (decided 2026-12-07)

Drivers are independent operators under contract with Kadao (no TODA partnership). Every ride is private ("arkila"): one-way, two-way, half-day or whole-day, at Kadao's rate card (Super Admin → Ride Rates).

**Money flow of one ride**

1. The tourist pays the **whole price online, before the ride**: the fare plus the booking fee (GCash or Maya QR, confirmed by an admin until a payment gateway is connected).
2. Kadao keeps its part of the booking fee plus its **commission** on the fare.
3. Kadao owes the driver the rest: **fare − commission + the driver's part of the booking fee**. The driver collects no cash for the booked trip.
4. Kadao pays drivers **weekly**, outside the app (cash, GCash, Maya or bank); the admin records each payment with its reference (Admin → Driver earnings), and the driver sees what is owed and what was paid.
5. Extras agreed on the spot (two-way waiting past the free time, day-tour overtime, extra kilometres) are paid in **cash to the driver**, only after the tourist confirms them in the app. Kadao takes nothing from extras.

Example (tricycle, one-way 10 km, ₱10 fee with ₱5 to the driver, 10% commission): the tourist pays ₱170 + ₱10 = ₱180; Kadao keeps ₱5 + ₱17 = ₱22; the driver is paid ₱170 − ₱17 + ₱5 = ₱158.

**Kadao never runs a booking at a loss.** The Super Admin also enters what the payment gateway charges (a percent plus a fixed fee per payment; 0 while QR payments are confirmed by hand). A fee schedule is refused when:
- the ride commission is below the gateway's percent (longer rides would lose money), or
- Kadao's part of the ride booking fee does not cover the gateway's cost on the fee plus its fixed fee, or
- the tour service fee does not cover the gateway's cost on itself.
Then Kadao's share of every ride, short or a whole day, covers what the gateway keeps.

**When a ride does not happen**

| Case | Tourist | Driver | Kadao |
| --- | --- | --- | --- |
| No driver takes the ride | Full refund (to GCash/Maya, or Kadao credit if they choose) | — | — |
| The tourist cancels before a driver accepted, or until 24 hours before pickup | Full refund | — | — |
| **The tourist cancels later** (less than 24 hours before pickup, driver already assigned) | Refund of the rest | Keeps 50% of the fare (paid weekly) | Keeps its booking fee |
| The driver cancels | Ride offered to another driver; the tourist keeps their booking | A strike on their record if less than 24 hours before pickup (3 in 7 days alert the admins) | — |
| **The tourist does not show** (the driver waited the no-show time at the pickup, location recorded) | **No refund** | Paid as if the trip was done | Keeps its share |
| The driver is late past travel + grace time | May ask for another driver, or cancel with a full refund | A strike | — |

The no-show rule protects drivers who blocked their time for a booked ride. A tourist who was at the pickup contacts Kadao support; the recorded location helps decide.

Both the 24 hours and the 50% are settings (Admin → Settings: *Free cancellation until*, *Late cancellation: driver keeps*). A booked ride is matched to a driver as soon as it is paid, even days ahead, so drivers can plan their days (see `docs/architecture/dispatch-engine.md`, "Booked charters").

**Resort pick-ups.** A resort can book a pick-up for a confirmed guest arriving today. It is priced like any one-way ride and **paid by the resort**: once the trip is completed (or the guest does not show) the full price is added to what the resort owes Kadao. It is taken from the resort's next payout (stay deposits), or the resort pays Kadao directly and an admin records it (Admin → Payouts). A pick-up cancelled before the trip costs the resort nothing. The driver is paid like any prepaid ride.

## Free listing vs Kadao Business

A marketplace only works if many places are listed, so **being listed and taking bookings stays free**. The subscription sells the tools that help a business keep and grow its customers.

| | Free listing | Kadao Business (subscription) |
| --- | --- | --- |
| Profile, photos, menu or rooms | ✓ | ✓ |
| Receive and answer bookings | ✓ | ✓ |
| Booking fee or commission applies | ✓ | ✓ (launch discount possible) |
| Customer list with booking history | — | ✓ |
| Repeat-guest tags and private notes | — | ✓ |
| Promos and announcements to past customers who opted in | — | ✓ |
| Reports (bookings, revenue, busy days) and CSV export | — | ✓ |
| Priority support | — | ✓ |

## Pricing and the launch offer

- **Base price: ₱200 per month** per business (one location). Question for Q19: should hotels and larger resorts pay more (for example ₱500), with ₱200 for small restaurants, carinderias and transients?
- **Launch offer: first 6 months free** for businesses that sign the Kadao Business contract during the launch period. The contract states the price that applies after the free months.
- **Founding partner (proposal):** businesses that join at launch keep their price for a fixed time (for example 12 months after the free period) even if prices go up. Rewards early partners and builds trust.
- **After the free months:** reminders 14, 7 and 1 days before the first bill; if unpaid, only the paid tools pause. **The listing and bookings keep working**, so tourists are never affected.
- **Launch discounts on booking fees and commissions:** set as dated settings (Kadao already versions fees by date), for example a lower fee or no commission for the first months, or for each business's first N bookings (P2-18).

## Billing (MVP: manual)

- Kadao sends a monthly invoice; the business pays by GCash, Maya or bank transfer; an admin records the payment reference (same pattern as cash-outs). Automatic recurring charges through the payment gateway can come later.
- Subscription fees, booking fees and commissions are Kadao's income: **Kadao issues the BIR invoice** for each. Ride fares pass through Kadao to the drivers: confirm with the tax adviser how to record them and whether to withhold (Q21). VAT registration is required once yearly gross sales pass the VAT threshold (₱3,000,000 at the time of writing): confirm with the tax adviser (Q21).

## Customer data and privacy

Today a resort sees only a guest's first name, on purpose. A CRM needs more (name, contact, booking history), so:

- The tourist **consents at booking** to share their contact with that business for that booking.
- Promos go **only to customers who opted in**, with a one-tap opt-out.
- The business contract includes a **data-sharing clause**: the business may use the data only for its own service and promos, keeps it safe, and deletes it on request.
- This depends on Kadao's Data Privacy Act set-up (Q10, Q20).

## Revenue arithmetic (illustrative, not forecasts)

Simple multiplication to show how the streams combine. Real numbers depend on prices agreed with businesses (Q19) and on tourist volume.

| Stream | Example volume | Per month |
| --- | --- | --- |
| Ride fee part | ₱5 × 30 rides a day × 30 days | ₱4,500 |
| Ride commission (if set to 10%) | ₱15 average × 30 rides a day × 30 days | ₱13,500 |
| Kadao Business | 20 businesses × ₱200 | ₱4,000 |
| Kadao Business | 50 businesses × ₱200 | ₱10,000 |
| Kadao Business | 200 businesses × ₱200 (several towns) | ₱40,000 |

During the 6 free months the subscription earns nothing; it starts adding up after launch, which is why booking fees carry the early months.

## Risks

- **Gateway cost on money Kadao only passes through.** Stay and event deposits and restaurant meal totals are paid online with Kadao's fee. A percent gateway fee on a large deposit can cost more than a flat fee: before a gateway is connected, set each service's percent (the fee is the higher of the flat fee and the percent).
- **Full refunds still cost the gateway fee** once a gateway is connected (most do not return their fee on a refund): free cancellations and rides nobody takes are a small cost to Kadao.
- **Unpaid resort pick-ups** → a resort with no deposits to take them from pays directly; the admin sees what each resort owes on Payouts.

- **Too few businesses pay** after the free months → keep the free listing valuable on its own, show each business what Kadao brought them (bookings, new customers) before the first bill.
- **Price too high for small places** → validate ₱200 with 5–10 Bolinao businesses before launch (Q19); consider a lower tier for carinderias and transients.
- **Customer data misuse by a business** → consent, opt-in promos, contract clause, ability to suspend the business's CRM access.
- **Transients** (private homes) need the LGU's answer on private rooms (Q16) before they can be listed.
