# Kadao features (what is built)

Owner: product · Last reviewed: 2026-12-10 · Status: Accepted

What the app does today, by who uses it. The roadmap phase files hold the specs (AC and TCs); this page is the short map. Update it in the same PR as a feature.

**Apps:** one web app (public site, tourist dashboard and every console) and one phone app for tourists, drivers and guides. The phone app is **not released**: its screens work against staging, but it has not run on a real phone ([launch checklist §9](../roadmap/launch-checklist.md)), including its sign-in with website accounts (R-16). **Payments:** until a real provider is connected (C-08), customers pay by **Kadao's own GCash or Maya QR** (decided 2026-12-07). At checkout they scan the QR, send the exact amount, and enter the wallet's reference number (a screenshot is optional). An admin checks the wallet and confirms, which pays the booking exactly as a gateway payment would, or rejects with a reason. A booking with a QR payment waiting does not expire and cannot be cancelled until it is checked. Refunds "to the original method" are sent back by hand from Kadao's wallet. Demo deployments without QR codes still simulate GCash, Maya and card.

## Public site (no sign-in)

- Landing page with the services and what is open in the town (service launch controls).
- Discover tourist spots; directories of resorts, restaurants (with menus) and local guides (profiles).
- Become a partner: who can work with Kadao, what to have ready, and how to start.
- About, Terms, Privacy, Refunds and Cookies pages.
- Rider delivery page: a restaurant's rider opens a secret link to see where to deliver and share their location.

## Tourist (web dashboard and phone app)

- **Account:** email sign-up and sign-in (Clerk on the web, with Google; legacy email and password), password reset, profile details and photo, emergency contact.
- **Rides (private charter, decided 2026-12-07):** no TODA partnership; Kadao sets its own prices (TODA fares only as a reference) and drivers are independent operators under contract with Kadao. Every ride is private ("arkila"): the driver takes no other passengers, and a breach by either side breaks the terms. Choose a vehicle (tricycle now; motorcycle and car shown as "coming soon"), a trip type (one-way, two-way with the same driver waiting, half-day or whole-day), places and a time. One and two-way are priced by road distance (straight line × a road factor) from the rate card; half and whole day are packages (hours and included km). Booked ahead only (at least 2 hours, up to 14 days) while payments are confirmed by hand; the full price is paid online and Kadao pays the driver weekly. A driver is asked as soon as the ride is paid; the tourist may ask for a driver they rode with before. Then: track the driver live from an hour before pickup, trip code, share location, chat, rate, SOS. Extras (waiting, overtime, extra km) are cash to the driver only if the tourist agrees in the app. The phone app books the same rides and handles the same extras. Rides booked before the change keep their cash-fare terms. A charter is offered only to drivers whose vehicle matches the one booked.
- **Report a problem** (driver didn't come, wrong price, lost item, behaviour), with a photo; the tourist sees the status and the admin's reply on the booking.
- **Report a fault in Kadao itself** (`/report-bug`, for testers of every role): what happened, steps, expected result, how bad, phone model, app version and up to 3 screenshots, 5 a day per account. The page shows Kadao's status and reply.
- **Language:** English or Filipino in the phone app (booking path).
- **Late driver:** after the expected travel time plus grace, ask for another driver or cancel.
- **Cancel and refunds:** a cancelled ride's fee goes back to the GCash or Maya it was paid with, or to Kadao credit if the tourist chooses; credit used comes back as credit.
- **Tours (decided 2026-12-11):** suggested routes (the former tour packages) booked as a half-day or whole-day ride; the driver gets the stops. Tour packages booked before stay viewable, with overtime confirmed in the app.
- **Stays:** browse resorts, rooms and availability, request or book a stay with an online deposit (due within 24 hours of the place confirming, a tenant setting; unpaid stays are then cancelled and the dates freed), promotions, cancel, ask for a deposit refund, review after the stay, request a driver pick-up through the resort (a private one-way ride from the town center at Kadao's rates, paid in full by the resort).
- **Restaurants:** browse menus, pre-order (dine-in, pickup or delivery) and pay online, follow the kitchen phases, cancel before cooking, event inquiries with a deposit, refund claims with photos (taken to Kadao within 7 days of a decline).
- **Guides:** browse accredited guides, request a guide for a date, see requests. Once the guide accepts, pay Kadao's booking fee online within the time shown (GCash or Maya QR, or the demo checkout), or the tour is cancelled; the guide's price is cash on the day.
- **Explore and cart (phone):** one search over places, stays, food, tours and guides; a food cart for one restaurant at a time, kept on the phone, as on the website.
- **Wallet:** Kadao credit balance and history; cash-out requests to GCash, Maya or bank (not promo credit).
- **When plans change:** a stay or guide request closes by itself if nobody answers within a day; a guide, place or restaurant that cancels after accepting must say why, and everything paid online goes back in full.
- **Favorites** (stays, restaurants, dishes, tours, guides), **notifications** and booking history with receipts.
- **Privacy:** download my data (JSON) and delete my account.

## Working with Kadao (web and phone, 2026-12-10)

- **Apply** to be a driver, guide, resort or restaurant from any account: one form per kind, with photos of the papers. Follow the status, read why it was declined, correct it and send it again, or withdraw it. The forms are defined once (`packages/core/src/partners.ts`), so a new kind is one entry plus what approving it creates.
- **Approved:** the same account gets the role and its record at once. On the phone, Account switches between travelling, driving and guiding; resorts and restaurants are run on the website.
- **Own photo and details** (name, mobile, birthday, address, emergency contact) for every role. Passengers see their driver's profile photo; admins are told when a driver changes it.

- **How Kadao reaches people (2026-12-11):** every notice is in the Updates list. With the phone app it also arrives as a phone alert; without it by SMS (rides, once switched on) or email. Staff alerts (SOS, payments to confirm) always go by email too. Accounts with a username add an email address and confirm it with a code. An open console rings on new notices. Owners and staff who open the phone app see their news there.

- **Without signal (phone app):** a ride with a driver starts and ends with the trip code, the passenger sees the code and the driver, and SOS works. Everything is kept on the phone and sent when signal returns, also after the app was closed; the server checks it then ([offline](../architecture/offline.md)).

## Driver (web and phone)

- **Go online** and offline; online drivers get rides that are due soon in turn. Booked rides reach every fitting driver, online or not, with the pickup date and time.
- Receive offers with an accept window; accept or decline (free skips, then the end of the turn order); missed offers in a row set the driver offline.
- Run the trip: start with the tourist's trip code, share GPS (screen kept awake), open the pickup or destination in Maps, end the trip, mark a no-show (after waiting, with location), give a trip back ("I can't make this pickup").
- Sign up with a driver's license, OR/CR, plate and seats, and accept the private-charter terms; the admin checks the papers before approving and records when they expire. Reminders go out 30, 7 and 1 day before; a driver with lapsed papers gets no offers.
- Charter trips show the trip type, times and "paid online: Kadao pays you ₱…"; the driver collects no cash except agreed extras, and is paid their share weekly.
- **Weekly pay:** what is due this payday, next payday's total, each trip and past payments, and the GCash, Maya or bank account it goes to (a change waits 48 hours).
- Earnings and activity for the day; ratings; updates.

## Guide (web and phone)

- Payouts (web): the guide's share of tours cancelled late, their payout account and the payouts sent.
- Profile and certificate (expiry tracked), availability calendar, answer requests, cancel an accepted tour with a reason (the day closes), complete bookings, reply to reviews. On the phone: requests, upcoming tours, open days, earnings and SOS; the rest is on the web.

## Resort owner (web console)

- Listing, photos and logo, location, rooms and rates, availability calendar (close nights), promotions, deposit percent, payout account, business permit upload (tier and expiry reminders).
- Bookings: answer requests, manual bookings, complete stays, cancel a confirmed stay with a reason (full refund), reply to inquiries; guest reviews and replies; driver pick-up requests; reports; updates.

## Restaurant owner (web console)

- Profile, opening hours, services (pre-orders, pickup, delivery, events), menu with photos and a sold-out switch, own delivery riders.
- Orders through the kitchen phases (paged inbox), cancelling a confirmed order with a reason (full refund), event inquiries and deposits, refund claims (refund, refunded in person, decline with photos).
- **Payouts:** statement (earned, refunds owed, held, paid out, pending), per-order lines and payout history, payout account (a change holds payouts for 48 hours).

## Dispatcher (web console)

- Live board of online, busy and offline drivers; set a driver online or offline; assisted mode for drivers without smartphones (accept for them, start and end their trips, give a trip back).

## Admin (web console)

- Dashboard, analytics and sales (net booking fees, refunds, Kadao revenue, driver fee share; exports).
- QR payments: confirm or reject what customers say they sent (amount, wallet, reference, screenshot), with the confirmed and rejected history.
- Refunds (QR payments to send back, cash-out queue, record cash-outs, balances, cancellations), promo credit (up to ₱1,000, pays bookings only, audited), payouts to restaurants and resorts (send, pause), the drivers' payday list (due now, next payday, where to send it, recorded with a reference), stay refund requests.
- Driver queue and verification, guides, resorts (tiers, permits), restaurants (approval). Each guide, resort and restaurant shows its strikes (cancelled or unanswered bookings) in the last 30 days; 3 alert the admins.
- Disputes (money reports, escalated restaurant claims), incidents and safety reports with a reply to the tourist, SOS log.
- **Weekly Report:** one Monday-to-Sunday week against the Gate 1 targets; CSV and print.
- **Bug reports:** what testers sent from `/report-bug`, filtered by status, severity and words; set New, Checking, Fixed or Won't fix and reply. Admins are alerted at once only when a tester can't continue.
- **Alerts** for a booked ride with no driver an hour before pickup, a QR payment waiting, an unanswered SOS and an old serious report.
- Ride Rates (read only; the dashboard shows them), Kadao fees per service (only the super admin publishes them), first-time platform setup (fees, then operations settings), settings (queue, tours, restaurants, stays, guides, refunds), users (suspend, personal details with logged reveals), activity log.

- **Updates** (every alert for admins), **emergency numbers** shown on SOS (Settings), and **Reset password** for a driver or staff member with a username (Users).
- **Applications:** check the answers and papers, approve or decline with a reason; or create an account for someone who came in person (any kind, approved at once).

## Super admin (web console)

- Everything the admin has, plus: publishing **Ride Rates** (per vehicle: base fare and km, per km, minimum, two-way waiting, half and whole-day packages, overtime and extra km, seats, bookable or "coming soon"; plus book-ahead time, booking window and road factor; each publish is a new version) and Kadao fees, beta invitations by email for any role (accepted through a verified Clerk sign-in; access can be removed), service launch controls, Kadao's GCash and Maya QR codes (account name, number and QR image; changes are audited), Platform Health (setup prerequisites and backend readiness), the data console (browse tables, edit reference data), suspending admins, and resetting demo data (demo deployments only).

## LGU viewer (web console)

- Read-only town dashboard (ride rates in force, resorts by tier, bookings by day, no tourist names); monitor Kadao fee versions and send advisory pricing change requests (they do not change or block pricing).

## Accountant (web console)

- Cash-out queue: send (with transfer reference) or decline.

## Behind the scenes

- Fairness and money rules run on the server: rotation, skips, timeouts, quotes, fees, refunds, payouts (pure rules in `packages/core`).
- Integer centavos everywhere; append-only credit ledger; idempotency keys on money mutations; audit log of staff actions.
- **SMS** for ride notices to people without the phone app, once `SEMAPHORE_API_KEY` is set (off today).
- Scheduled jobs: dispatch deadlines, admin alerts, driver paper reminders, order and event settlement, permit and certificate reminders, purging old SOS locations, stale trip points, unused uploads, idempotency keys and year-old claim photos.
- Security: role permissions in `packages/core/src/roles.ts`, tenant isolation, upload checks and rate limits, browser security headers. See [security](../security/security.md) and [privacy](../security/privacy.md).
