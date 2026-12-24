# Super admin check 2026-12-24: easier to understand, and more bugs fixed

Scope: every page under `/admin`, opened as Super Admin on a local demo at 1440 and 390 px, plus the server functions behind them.

Proof: `audit2026_12_24_admin.test.ts`, and web tests next to the components.

## Bugs fixed

| Severity | Bug | Fix | Proof |
| --- | --- | --- | --- |
| High | A field inside a table lost focus after every letter: "REF123" became "R" (driver pay Reference, QR payment Reason). | The shared table keeps its fields while you type. | test |
| Medium | Leaving a page with a window open made its button dead when you came back, until a reload. | The window comes back with its page. | test |
| Medium | An extra ride place could be added without a pin or with a pin abroad, twice, and never seen or removed. | Map pin inside the Philippines, no doubles, a list with Remove. | test, clicked |
| Medium | System check said payments were not set up although a Kadao QR was. | Ready once a GCash or Maya QR is saved. | test |
| Medium | Emergency numbers: the check for digits looked for the letter "d". | Looks for digits. | test |
| Low | The red button for risky actions was blue. | Red. | seen |
| Low | Reject, suspend, hide, pause, turn off a QR, confirm a payment and publish prices happened on one tap. | Each asks first. | clicked |
| Low | Page search for "price" showed Payments first. | Matches words; a page's own name first. | test |
| Low | The drivers table hid its buttons on a laptop screen. | Narrower columns. | seen |
| Low | Raw dates, codes and database names in the activity log, records, sales and messages. | Plain words, names and dates. | test, seen |

## Easier to use

- Side menu in groups that fold (Today, Money, Safety, Partners, Marketing, Reports, Setup) with the number that waits.
- Plain page names, each with one line that says what the page is for. The addresses did not change.
- Settings: services first, rules in groups, problems shown next to the field, and one list of changes before saving.
- All records: opens in words, private details stay hidden until "Show".

## Not tested

- Real payouts, refunds and emails (no money or mail was sent).
- The production site.
