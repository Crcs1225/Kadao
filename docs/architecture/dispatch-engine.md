# Dispatch engine

Owner: @Marc · Status: Accepted · Last reviewed: 2026-12-10
Code: rules `packages/core/src/queue.ts` · engine `packages/backend/convex/lib/dispatch.ts` · API `packages/backend/convex/dispatch.ts`

## Rules

1. Only **approved, online** drivers with valid papers are in the turn order. A ride booked ahead needs papers that are still valid on the day of the ride.
2. Offers go by **rotation**, never by proximity or phone speed.
3. A driver sees destination and fare, then has **30 s** (tenant setting) to accept or decline.
4. A decline or timeout keeps the driver's place while **free skips** remain (tenant setting); after that the driver moves to the back.
5. **Separate rotations** for `ride`, `tour` (arkila) and `advance` (Phase 2).
6. **No terminal (private charters, 2026-12-07; check-in removed 2026-12-09).** Drivers tap **Go online** in the app instead of entering a terminal code. Online drivers form the rotation for rides that are due now. The town's dispatch area (the `terminals` record the rotations hang off) is created automatically with the first booking or the first driver going online, so it is not a setup step and `/healthz` does not check it.
7. **Assisted mode:** a dispatcher can accept for a driver by call or SMS. For a driver without a smartphone, the dispatcher can also start an assisted trip using the tourist's trip code and complete it after confirming the driver received the cash fare.
8. **Cancellation (Phase 1):** a driver-cancelled booking goes to the next driver in rotation and counts against the canceller.
   Built 2026-12-01: the driver (or the dispatcher for an assisted driver) gives back an accepted trip before it starts. The trip gets fresh offer rounds and a new dispatch window, the tourist keeps the paid fee, and a `driver_cancelled` trip event is recorded. A 3rd cancel within 7 days (`DRIVER_CANCEL_ALERT`, to confirm with TODA) notifies the admins. A trip taken back from a suspended driver also gets fresh offer rounds.
   **Phase 2:** reopen to same-destination drivers, tourist picks; near pick-up time, nearest driver along route.
9. **Late driver (decided 2026-12-01):** once the assigned driver is late by the expected travel time plus a grace period (tenant settings `pickupTravelMinutes` 15 and `pickupGraceMinutes` 10, counted from the assignment or the scheduled pickup, whichever is later), the tourist may ask for another driver (the trip goes back to the line with fresh offer rounds and the fee stays paid) or cancel (the fee goes back to how it was paid; see rule 12). Nothing happens on its own. The driver's trip is cancelled in their app and counted against them like a driver cancel.
10. **Unanswered offers (decided 2026-12-01):** a driver who leaves `missedOffersBeforeCheckout` (3) offers in a row unanswered is checked out and told so. Any answer or check-in resets the count. There is no other penalty and no hidden down-ranking: repeat cancels and late arrivals go to the admin, who decides on a suspension.
11. **No-show on a two-way ride (decided 2026-12-01):** the fee of the way there is kept; the paid way back is cancelled and its fee given back (rule 12).
12. **Where a refunded ride fee goes (decided 2026-12-06):** to the GCash or Maya it was paid with (the demo gateway records it on the payment as `refund`); the part paid with Kadao credit goes back as credit. When the tourist cancels, they may choose Kadao credit for all of it instead (`refundTo: "credit"`). System cancellations (no driver found, dispatch window over, a way back cancelled with its way there) always use the original method. A fee a resort paid for its guest's pick-up is never refunded to the tourist. Each payment is refunded at most once (`refundRide` in `lib/booking.ts`).
13. **Live trip location (decided 2026-12-06):** shared only while Kadao is open on screen (foreground). The screen is kept awake while a phone shares GPS (`expo-keep-awake`; the Screen Wake Lock API on the web), the other party sees "location updated X min ago", and drivers get an "Open the pickup / destination in Maps" link. To keep Convex calls low (free plan), a phone sends a point only after moving 30 m (at most every 15 s) and otherwise a heartbeat every 30 s (`shouldSendLocation` in `packages/core/src/tripTracking.ts`). Background tracking during active trips (Google Play background-location declaration) comes only if pilot data shows frozen driver pins (backlog M-07).
12. On paid arkila/full-service trips the driver takes no other passengers unless the tourist agrees.

## Booked charters (decided 2026-12-08)

Private charters (2026-12-07) are booked ahead and paid in full. So that drivers can plan their days, a booked charter is matched to a driver **as soon as it is paid**, even days before the ride. Rules (`packages/core/src/charterDispatch.ts`, engine `offerBookedCharter` in `lib/dispatch.ts`):

1. **Who is asked:** every approved driver with the booked vehicle, whether or not they are online, whose other booked rides leave room for it (each ride's busy time, from pickup to its expected end, plus a 30-minute gap). Order: fewer upcoming booked rides first, then whoever last got a charter longest ago, then the longest on Kadao. One driver at a time; each driver once per round, `maxOfferRounds` rounds.
2. **Time to answer:** `advanceAcceptMinutes` (15) for a ride more than 3 hours away, the usual accept window otherwise. A driver gets a notification with the date. Passing or missing such an offer costs no place in the online rotation and does not count toward being set offline.
3. **Nobody accepts:** the admins are told, and the ride is offered again every 2 hours. An hour before pickup it is offered to online drivers in turn; still without a driver half an hour before pickup, it is cancelled, refunded in full, and the admins are told. An hour before pickup the admins also get a "No driver yet" alert (`opsWatch.ts`), while there is still time to call a driver.
4. **Accepted for later:** the driver keeps working (stays in line, takes trips that fit around it) and sees it under *Booked rides*. The tourist is told who is coming and when. **An hour before pickup** it is due: the driver leaves the line, and both are reminded.
5. **The driver gives it back:** it is offered to other drivers again. Long before pickup (more than `freeCancelHours`, 24 h) it is not counted against the driver; later it is a `driver_cancelled` strike like any give-back.
6. **The tourist cancels after a driver accepted:** free, with everything back, until `freeCancelHours` (24 h) before pickup. Later, the driver keeps `lateCancelPercent` (50%) of the fare, paid with their weekly earnings; Kadao keeps its booking fee; the rest is refunded (`bookings.lateCancel`). Before a driver accepts, cancelling is always free.

7. **Asking for a driver (decided 2026-12-08):** when booking, the tourist may pick a driver they rode with before (a completed ride, same vehicle, not seriously reported by them; `bookings.pastDrivers`). That driver is asked first (`requestedFirst`); if they pass or do not fit, fair order follows. The driver is told a past passenger asked for them. Tourists never pick from a list of all drivers, so work is not piled onto a few.
8. **A different driver:** once per ride, until `freeCancelHours` (24 h) before pickup, the tourist may ask for a different driver for free (`bookings.askOtherDriver`). The ride is offered again with fresh rounds, never to that driver (`notDriverIds`), and it is not counted against the driver.

Rides are booked ahead only for now (decided 2026-12-08). "Ride now" with nearby drivers by GPS waits until payments confirm automatically.

**Contact and arrival (decided 2026-12-08):** a ride needs the tourist's mobile number (`phone_required`; the booking form asks for it). While a ride is accepted or under way, the driver sees the tourist's number and the tourist sees the driver's, with Call and Text buttons; before and after, neither. When the driver is at the pickup they tap "I've arrived" (`dispatch.markArrived`, only for the ride they are serving now): the tourist is alerted once.

**Phone alerts:** every notice (`lib/notifications.ts`) is also sent to the person's phones that have the Kadao app (Expo push tokens, `push.register`); a ride notice to someone without the app goes by SMS when `SEMAPHORE_API_KEY` is set (`sms.ts`; never from a demo backend), otherwise nothing is scheduled.

Resort pick-ups are charters for right now: they go to online drivers in turn like any ride.

## Offer lifecycle

```
booking.offering
   │
   ▼
pick nextCandidate(queue, alreadyOffered)
   │ none ──► wait for an eligible driver or cancel after the offer rounds are exhausted
   ▼
create offer(expires_at = now + window) ──► push + realtime to driver (and dispatcher view)
   │
   ├─ accept (driver or dispatcher, before expires_at) ──► queue.accept, booking.accepted
   ├─ decline ──► queue.decline (skip logic), alreadyOffered += driver, loop
   └─ expires_at passes (Convex scheduler) ──► treated as decline, loop
```

## Concurrency

- One active offer per booking: `offerNext` creates an offer only when the booking has none open (same transaction).
- A driver holds at most one active offer.
- Accept is one Convex mutation (serializable): check `Date.now() < expiresAt`, update offer, booking and both lines. Late accepts get `offer_expired`.
- The Convex scheduler is the only writer of timeouts: creating an offer schedules `dispatch.expireOffer` in the same transaction. Clients never mark an offer expired.
- A driver who goes online joins both the ride and the tour rotation; accepting removes them from both, and they go online again after the trip.
- Dispatch rechecks waiting bookings after a decline, timeout, cancellation, acceptance, trip completion, or driver check-in or checkout. Drivers who leave the line or become ineligible stop counting toward the current round. While no eligible driver is in line (empty, or only suspended drivers), a booking waits for a check-in instead of using up rounds, so a briefly empty line never cancels a paid booking. Scheduled rides are started only by their own scheduled job at pickup time. After all rounds are exhausted, the booking is cancelled and its fee becomes tourist credit.
- Scheduled rides become eligible for offers at their saved pickup time.
- The phone and dispatcher board estimate the remaining time using a server clock sample and elapsed time on the device. Convex enforces the expiration for both acceptance and decline, and its scheduler records timeouts.
- Daily earnings use the trip completion date in Asia/Manila. Completing a trip increments the driver's trip count once.

## Fairness metrics (feed Gate 1)

- Offers per driver per day, by rotation.
- Accept rate within window; median response time.
- Skips used; moves-to-back.
- Earnings per driver vs TODA-reported baseline.

## Settings (per tenant, versioned)

Decided 2026-12-01. Every number below is a setting, not code. Each change is a new version with an effective date; bookings keep the values they were made with. The full list, with limits, is `OPS_SETTINGS` and `FEE_SETTINGS` in `packages/core/src/settings.ts`.

| Who | What | Where |
| --- | --- | --- |
| Admin drafts, Super Admin publishes | Kadao fees per service: ride booking fee and driver share, tour, restaurant pre-order, event deposit, stay deposit | Admin > Kadao Fees |
| Admin drafts, Super Admin publishes | Official TODA fare tables, with their recorded approval reference | Admin > Fare Management |
| LGU monitors and requests changes | Pricing feedback on fares and fees. Requests are advisory and leave rates unchanged. | LGU review |
| Admin, with the TODA agreement reference | Accept window (30 s), free skips (3), passes through the line (2), driver travel + grace (15 + 10 min), tourist no-show wait (15 min), missed offers before check-out (3), tour cutoff and overtime | Admin › Settings (marked TODA) |
| Admin | Time to find a driver (30 min), time to pay (30 min), unpaid bookings (3), gap before the way back (30 min), driver alert (3 in 7 days), restaurant and event windows, deposit release days, default stay deposit, guide booking range and group size, cash-out review threshold | Admin › Settings |
| Each business | Its own prices, deposit % and delivery fee | Its own console, within Kadao's caps |

Security and technical limits stay in code: trip-code lockout, page sizes, upload sizes, password rules, and caps on what a business may enter.
