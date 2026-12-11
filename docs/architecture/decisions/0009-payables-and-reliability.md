# 0009 One table of payments, one reliability module, admin split by area

Status: Accepted · 2026-12-11 · Follows [0008](0008-shared-helpers-and-town.md)

## Context

The second 2026-12-11 review (`codebase-design`) found that adding the guide fee touched about eight files: QR
payments, refunds, sales and payout statements each listed the kinds of payment themselves. The phone app had four
copies of the pay-button logic. Drivers' and partners' strikes were counted in two places with different rules,
the two "time to pay ran out" jobs repeated the same checks, and `admin.ts` held drivers, resorts, guides, reports
and settings in 800 lines.

## Decision

- **`lib/payables.ts`**: one entry per kind of online payment (ride, stay, pre-order, event, guide fee): what is due,
  its name, how to pay it when an admin confirms a QR payment, and what happens when one is refused. QR payments,
  sales and payout statements read it; their plain names (refund wording, sales bucket) are in `lib/payableKinds.ts`,
  which the gateway reads without importing the booking modules. A new kind is one entry; the type checker asks for it.
- **`@kadao/ui/use-payment`**: the pay button of every checkout on the web and the phone (one payment at a time,
  the declined-payment sentence, then where to go).
- **`lib/deadlines.ts` `payDeadlinePassed`**: wait while a QR payment is checked, come back if early, else free it.
- **`lib/reliability.ts`**: drivers' strikes (trip events, `queue.driverAlert*`) and partners' (`partnerStrikes`,
  the new `partners.alertStrikes` / `partners.alertDays` town settings). `partnerLetDown()` tells the people concerned
  and records the strike together, so no path does one without the other. Admins may excuse a partner's strike.
- **Guides are a payout business** (`lib/payoutAccount.ts` `Business` carries name and owner), so their share of a
  late-cancelled tour goes through Payouts like a resort's deposits.
- **`admin.ts` split**: `adminDrivers.ts`, `adminPartners.ts`, `adminReports.ts`; shared page helpers in
  `lib/adminPages.ts`. `admin.ts` re-exports the moved functions under their old names until production serves the
  website that uses the new ones; then the aliases are removed.

## Kept on purpose

- The `tours` table keeps its name although its rows are now suggested routes (and `bookings.tourId` points at one
  on a day ride). Renaming a table holding production data needs a copy-and-rewrite migration of every booking that
  refers to it, for no change in behaviour; the glossary explains the name instead.
