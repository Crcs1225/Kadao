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

## Credits (MVP)

- Sources: cancellation of a paid fee/deposit, approved refund reversal, admin promo. **No top-ups.**
- Uses: booking fee and deposit at checkout only.
- Stored as append-only `ledger_entries`; balance = sum. See `balance()` and `append()` in core.
- Promo credit issuance writes an audit entry with the issuing admin.
- Expiry: **disabled** until legal advice (Q9).

## Cash refunds (MVP)

```
Tourist requests refund (amount ≤ balance, reason)
   ▼
Accountant queue ── reject (reason) ──► tourist notified, credit untouched
   │ approve
   ▼
Accountant sends money to ORIGINAL GCash/Maya/bank account, records payment reference
   ▼
ledger: debit_cash_refund (amount, refund_request_id, payment_ref) + audit entry
```

- MVP (2026-11): transfers are made by hand. Staff can also record a cash-out arranged by phone, SMS or email (`refunds.recordCashout`); it follows the same rules (amount ≤ balance, transfer reference, ledger + audit + notification).
- Accountant role sees refund requests and payment references only.
- Flag: more than 2 refund requests per user in 30 days → admin review.

## Driver payouts

- Driver share of booking fee accrues per completed trip.
- Paid on a schedule agreed with TODA (Q14); each payout has a reference and covers a closed period.
- Drivers see accrued, paid and pending amounts in the app.

## Later (Phase 3)

Move holding of funds to a licensed payment partner if balances grow or regulators require it.
