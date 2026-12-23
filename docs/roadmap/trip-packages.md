# Trip packages

Decided by the owner on 2026-12-21.

- **Who sells:** only Kadao admins build packages, from listings that partners already offer.
- **Price:** each part keeps its normal price. The package takes off a discount: a percentage, or a fixed amount in centavos. The discount is shown as one line.
- **Tiers:** a package has up to 3 levels (Basic, Standard, Premium). Each level picks its own parts, for example a better room or an extra tour.
- **Booking:** one checkout and one payment. The payment creates the normal bookings (ride, stay, food, tour), all linked by `packageBookingId`. Each booking still moves on only by QR scan.

## Tasks

| ID | Task | Acceptance |
|---|---|---|
| TP-01 | Core: `packagePrice(parts, discount)` | Integer centavos. The discount is never more than the total. Tests cover the full range. |
| TP-02 | Schema: `tripPackages` (tenant, title, photos, days, status) and `packageTiers` (tier, parts, discount); `packageBookings` (tourist, tier, total, payment) | New tables are added to `ALL_TABLES`, to `data.ts` and to the account export and deletion. |
| TP-03 | Admin editor `/admin/packages` | Create, edit and publish a package. A part from an inactive listing blocks publishing. |
| TP-04 | Tourist page `/packages/[slug]` and phone screen | Shows the tiers side by side with the saving. No gap labels. |
| TP-05 | Checkout | One payment, then the linked bookings are created in one mutation. If one part is full, nothing is booked and the tourist is told which part. |
| TP-06 | Payment confirm/reject (manual QR) | Confirm releases every linked booking. Reject or cancel cancels them all. The refund follows the existing rules for each part, minus that part's share of the discount. |
| TP-07 | Partners | Each partner sees only its own booking, with its own share of the payout. The discount is split in proportion to each part's price unless Kadao funds it. |

## Open for the owner

- Who funds the discount: Kadao, or the partners in proportion to their part?
