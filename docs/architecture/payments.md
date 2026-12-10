# Payments, credits and refunds

Owner: @Marc · Status: Proposed · Last reviewed: 2026-11-28
Code: `packages/core/src/pricing.ts`, `packages/core/src/ledger.ts`

## What is paid how

| Component | Paid to | How | Through app? |
| --- | --- | --- | --- |
| TODA fare | Driver | Cash at trip end | No, shown only |
| Booking fee | Platform (share to driver) | GCash / Maya online at booking | Yes |
| Tour package price | Driver | Cash | No, shown only |
| Tour service fee | Platform | Online | Yes |
| Deposit (~30%, advance only) | Platform holds, applied to booking | Online | Yes |
| Overtime | Driver | Cash, confirmed in app | Recorded, not charged online (Phase 1) |

The tourist sees every amount before paying. The server recomputes every quote from the fare table and settings versions in force; client-sent amounts are ignored.

## Provider integration (Q8 open)

- Use a PH payment aggregator that supports GCash and Maya with hosted checkout and webhooks.
- `payments` row created before redirect with `status = pending`, `idempotency_key`.
- Webhook signature verified; processing is idempotent on `provider_reference`.
- Reconciliation job compares provider settlement reports with `payments` daily.

## Cancelled rides and tours (decided 2026-12-06)

- A paid booking fee that is refunded goes back to the **GCash or Maya it was paid with**; any part paid with credit goes back as credit.
- The tourist may choose **Kadao credit** for the whole refund when they cancel (`refundTo: "credit"` on `bookings.cancel` and `bookings.giveUpOnDriver`).
- System cancellations (no driver, dispatch window over, a way back cancelled with its way there) always refund to the original method.
- A fee paid by a resort for its guest's pick-up is never refunded to the tourist.
- The refund is recorded on the payment (`payments.refund = { toMethod, toCredit, at }`). Each payment is refunded once.
- **QR payments (until a gateway is connected, C-08):** money that goes back to GCash or Maya becomes a `refundTransfers` row. Staff see it under Refunds → To send back, send it from Kadao's wallet and record the transfer reference; the customer sees it in their Wallet and is told when it is sent. After a day without an answer the admins are alerted. Simulated demo payments create no row.
- A booked ride can be paid until an hour before pickup. A QR payment confirmed after the pickup time is recorded, then cancelled and refunded in full.
- **QR Payments has three answers:** confirm; reject (the money is not in the wallet); send back (it is there, but the booking cannot use it).
- Restaurant orders, event deposits and stay deposits already refund to the original method through the gateway (`refundInFull`, `refundPart`, `refundAfterRelease`).

## Credits (MVP)

- Sources: a cancellation refunded as credit (the part paid with credit, or the whole fee when the tourist chooses credit), approved refund reversal, admin promo. **No top-ups.**
- Uses: booking fee and deposit at checkout only.
- Stored as append-only `ledger_entries`; balance = sum. See `balance()` and `append()` in core.
- **Promo credit pays bookings only and is never cashed out** (owner, 2026-12-10). Checkout uses promo credit first. A cancelled booking gives back as promo credit what was paid with it, so cancelling cannot turn it into cash. Each ledger entry keeps its promo part and the promo credit left (`promo`, `promoAfter`; `promoPart()` in core). An account with only promo credit left can be deleted; the credit is lost.
- Promo credit issuance writes an audit entry with the issuing admin.
- Expiry: **disabled** until legal advice (Q9).

## Cash refunds (MVP)

```
Tourist requests refund (amount ≤ balance without promo credit, reason)
   ▼
Accountant queue ── reject (reason) ──► tourist notified, credit untouched
   │ approve
   ▼
Accountant sends money to ORIGINAL GCash/Maya/bank account, records payment reference
   ▼
ledger: debit_cash_refund (amount, refund_request_id, payment_ref) + audit entry
```

- MVP (2026-11): transfers are made by hand. Staff can also record a cash-out arranged by phone, SMS or email (`refunds.recordCashout`); it follows the same rules (amount ≤ balance without promo credit, transfer reference, ledger + audit + notification).
- Accountant role sees refund requests and payment references only.
- Flag: more than 2 refund requests per user in 30 days → admin review.

## Business payouts

Staff send the pending amount from Kadao's wallet or bank to the account shown, then record it (`payouts.send`) with its transfer reference. The amount must still be what is pending, and nobody records a payout for their own business. Changing the owner of a resort clears the old owner's payout account.

## Driver payouts

- Driver share of booking fee accrues per completed trip.
- Paid on a schedule agreed with TODA (Q14); each payout has a reference and covers a closed period.
- Drivers see accrued, paid and pending amounts in the app.

## Later (Phase 3)

Move holding of funds to a licensed payment partner if balances grow or regulators require it.
