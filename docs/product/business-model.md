# Business model

Owner: @Marc · Last reviewed: 2026-11-30 · Status: proposal, prices to be validated (Q19)

Kadao earns from **bookings** (a small fee on each one) and from **businesses** (a monthly subscription for business tools). Rides bring tourists into the app; tours, restaurants, resorts and the business subscription carry the income. Over time several small, independent streams add up, and the subscription is steady even in the low season.

## Income streams

| # | Stream | Who pays | How much (current or proposed) | Status |
| --- | --- | --- | --- | --- |
| 1 | Ride booking fee (Kadao's share) | Tourist | ₱10 fee, ₱5 to Kadao, ₱5 to the driver (`BOLINAO_PILOT.fees`) | Built (demo) |
| 2 | Tour service fee | Tourist | Flat fee per tour (`tourServiceFee`) | Built (demo) |
| 3 | Restaurant booking fee | Tourist | Flat fee per pre-order | Spec P2-13 |
| 4 | Commission on resort, hotel and transient bookings | Business | % or flat per confirmed booking, launch discount first | Roadmap P2-11 |
| 5 | **Kadao Business subscription** (CRM and business tools) | Restaurant, resort, hotel, transient | **₱200 / month**, first 6 months free at launch; larger places possibly more (Q19) | New: P2-16, P2-17 |
| 6 | Featured placement / paid listings | Business | Later | Later (Phase 3) |

Fares, tour prices, meals and room rates are **never** Kadao income: they belong to the driver or the business (for restaurant meals, see "Money flow" in the Phase 2 roadmap: Kadao never holds meal money).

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
- Subscription fees, booking fees and commissions are Kadao's income: **Kadao issues the BIR invoice** for each. VAT registration is required once yearly gross sales pass the VAT threshold (₱3,000,000 at the time of writing): confirm with the tax adviser (Q21).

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
| Ride fee share | ₱5 × 30 rides a day × 30 days | ₱4,500 |
| Kadao Business | 20 businesses × ₱200 | ₱4,000 |
| Kadao Business | 50 businesses × ₱200 | ₱10,000 |
| Kadao Business | 200 businesses × ₱200 (several towns) | ₱40,000 |

During the 6 free months the subscription earns nothing; it starts adding up after launch, which is why booking fees carry the early months.

## Risks

- **Too few businesses pay** after the free months → keep the free listing valuable on its own, show each business what Kadao brought them (bookings, new customers) before the first bill.
- **Price too high for small places** → validate ₱200 with 5–10 Bolinao businesses before launch (Q19); consider a lower tier for carinderias and transients.
- **Customer data misuse by a business** → consent, opt-in promos, contract clause, ability to suspend the business's CRM access.
- **Transients** (private homes) need the LGU's answer on private rooms (Q16) before they can be listed.
