# Kadao features (what is built)

Owner: product · Last reviewed: 2026-12-06 · Status: Accepted

What the app does today, by who uses it. The roadmap phase files hold the specs (AC and TCs); this page is the short map. Update it in the same PR as a feature.

**Apps:** one web app (public site, tourist dashboard and every console) and one phone app for tourists, drivers and guides. The phone app is **paused** (2026-12-06): it builds and its tests run, but device checks wait in the [launch checklist §9](../roadmap/launch-checklist.md). **Payments:** until a real provider is connected (C-08), customers pay by **Kadao's own GCash or Maya QR** (decided 2026-12-07). At checkout they scan the QR, send the exact amount, and enter the wallet's reference number (a screenshot is optional). An admin checks the wallet and confirms, which pays the booking exactly as a gateway payment would, or rejects with a reason. A booking with a QR payment waiting does not expire and cannot be cancelled until it is checked. Refunds "to the original method" are sent back by hand from Kadao's wallet. Demo deployments without QR codes still simulate GCash, Maya and card.

## Public site (no sign-in)

- Landing page with the services and what is open in the town (service launch controls).
- Discover tourist spots; directories of resorts, restaurants (with menus) and local guides (profiles).
- About, Terms, Privacy, Refunds and Cookies pages.
- Rider delivery page: a restaurant's rider opens a secret link to see where to deliver and share their location.

## Tourist (web dashboard and phone app)

- **Account:** email sign-up and sign-in (Clerk on the web, with Google; legacy email and password), password reset, profile details and photo, emergency contact.
- **Rides (private charter, decided 2026-12-07):** no TODA partnership; Kadao sets its own prices (TODA fares only as a reference) and drivers are independent operators under contract with Kadao. Every ride is private ("arkila"): the driver takes no other passengers, and a breach by either side breaks the terms. Choose a vehicle (tricycle now; motorcycle and car shown as "coming soon"), a trip type (one-way, two-way with the same driver waiting, half-day or whole-day), places and a time. One and two-way are priced by road distance (straight line × a road factor) from the rate card; half and whole day are packages (hours and included km). Booked ahead only (at least 2 hours, up to 14 days) while payments are confirmed by hand; the full price is paid online and Kadao pays the driver weekly. The driver is found about an hour before pickup. Then: track the driver live, trip code, share location, rate, report a problem, SOS. Extras (waiting, overtime, extra km) are cash to the driver only if the tourist agrees in the app. The phone app (paused) books the same private rides. Rides booked before the change keep their cash-fare terms. A charter is offered only to drivers whose vehicle matches the one booked.
- **Late driver:** after the expected travel time plus grace, ask for another driver or cancel.
- **Cancel and refunds:** a cancelled ride's fee goes back to the GCash or Maya it was paid with, or to Kadao credit if the tourist chooses; credit used comes back as credit.
- **Tours:** browse tour packages and book them (offered to drivers through the tour rotation); overtime confirmed in the app.
- **Stays:** browse resorts, rooms and availability, request or book a stay with an online deposit (due within 24 hours of the place confirming, a tenant setting; unpaid stays are then cancelled and the dates freed), promotions, cancel, ask for a deposit refund, review after the stay, request a driver pick-up through the resort (a private one-way ride from the terminal at Kadao's rates, paid in full by the resort).
- **Restaurants:** browse menus, pre-order (dine-in, pickup or delivery) and pay online, follow the kitchen phases, cancel before cooking, event inquiries with a deposit, refund claims with photos (taken to Kadao within 7 days of a decline).
- **Guides:** browse accredited guides, request a guide for a date, see requests.
- **Wallet:** Kadao credit balance and history; cash-out requests to GCash, Maya or bank.
- **Favorites** (stays, restaurants, dishes, tours, guides), **notifications** and booking history with receipts.
- **Privacy:** download my data (JSON) and delete my account.

## Driver (web and phone)

- Check in at the terminal (code or QR), join the fair rotation queue, check out.
- Receive offers with an accept window; accept or decline (free skips, then back of the line); missed offers in a row check the driver out.
- Run the trip: start with the tourist's trip code, share GPS (screen kept awake), open the pickup or destination in Maps, end the trip, mark a no-show (after waiting, with location), give a trip back ("I can't make this pickup").
- Sign up with a driver's license, OR/CR, plate and seats, and accept the private-charter terms; the admin checks the papers before approving.
- Charter trips show the trip type, times and "paid online: Kadao pays you ₱…"; the driver collects no cash except agreed extras, and is paid their share weekly (recorded by the admin).
- Earnings and activity for the day; ratings; updates.

## Guide (web and phone)

- Profile and certificate (expiry tracked), availability calendar, answer requests, complete bookings, reply to reviews.

## Resort owner (web console)

- Listing, photos and logo, location, rooms and rates, availability calendar (close nights), promotions, deposit percent, payout account, business permit upload (tier and expiry reminders).
- Bookings: answer requests, manual bookings, complete stays, reply to inquiries; guest reviews and replies; driver pick-up requests; reports; updates.

## Restaurant owner (web console)

- Profile, opening hours, services (pre-orders, pickup, delivery, events), menu with photos and a sold-out switch, own delivery riders.
- Orders through the kitchen phases (paged inbox), event inquiries and deposits, refund claims (refund, refunded in person, decline with photos).
- **Payouts:** statement (earned, refunds owed, held, paid out, pending), per-order lines and payout history, payout account (a change holds payouts for 48 hours).

## Dispatcher (web console)

- Live queue board; check drivers in and out; assisted mode for drivers without smartphones (accept for them, start and end their trips, give a trip back).

## Admin (web console)

- Dashboard, analytics and sales (net booking fees, refunds, Kadao revenue, driver fee share; exports).
- QR payments: confirm or reject what customers say they sent (amount, wallet, reference, screenshot), with the confirmed and rejected history.
- Refunds (cash-out queue, record cash-outs, balances, cancellations), promo credit (up to ₱1,000, audited), payouts to restaurants and resorts (send, pause), drivers' fee-share settlements (recorded with a reference), stay refund requests.
- Driver queue and verification, guides, resorts (tiers, permits), restaurants (approval).
- Disputes (escalated restaurant claims), incidents and safety reports, SOS log.
- Ride Rates (read only; the dashboard shows them), older TODA fare tables (kept for past bookings only), Kadao fees per service (only the super admin publishes them), first-time platform setup (operations settings, terminal and queue), settings (queue, tours, restaurants, stays, guides, refunds), users (suspend, personal details with logged reveals), activity log.

## Super admin (web console)

- Everything the admin has, plus: publishing **Ride Rates** (per vehicle: base fare and km, per km, minimum, two-way waiting, half and whole-day packages, overtime and extra km, seats, bookable or "coming soon"; plus book-ahead time, booking window and road factor; each publish is a new version) and Kadao fees, beta invitations by email for any role (accepted through a verified Clerk sign-in; access can be removed), service launch controls, Kadao's GCash and Maya QR codes (account name, number and QR image; changes are audited), Platform Health (setup prerequisites and backend readiness), the data console (browse tables, edit reference data), suspending admins, and resetting demo data (demo deployments only).

## LGU viewer (web console)

- Read-only town dashboard (fare table in force, resorts by tier, bookings by day, no tourist names); monitor fare and fee versions and send advisory pricing change requests (they do not change or block pricing).

## Accountant (web console)

- Cash-out queue: send (with transfer reference) or decline.

## Behind the scenes

- Fairness and money rules run on the server: rotation, skips, timeouts, quotes, fees, refunds, payouts (pure rules in `packages/core`).
- Integer centavos everywhere; append-only credit ledger; idempotency keys on money mutations; audit log of staff actions.
- Scheduled jobs: dispatch deadlines, order and event settlement, permit and certificate reminders, purging old SOS locations, stale trip points, unused uploads, idempotency keys and year-old claim photos.
- Security: role permissions in `packages/core/src/roles.ts`, tenant isolation, upload checks and rate limits, browser security headers. See [security](../security/security.md) and [privacy](../security/privacy.md).
