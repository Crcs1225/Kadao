# Screen inventory

Owner: @Marc · Status: Proposed · Last reviewed: 2026-11-28
Maps each Superdesign draft to a route in `apps/mobile`, the Convex data it needs, the roadmap task, and **what must change** so the UI matches the business rules in the plan.

Legend: ✅ use as designed · ✏️ adapt · ⛔ remove for MVP

## Tourist (mobile)

| # | Draft | Route | Data (Convex) | Task | Changes |
| --- | --- | --- | --- | --- | --- |
| 1 | Home | `/tourist` (tab Home) | `catalog.featuredSpots`, `me.profile` | D-03 | ✅ Greeting uses profile first name. "TODA Verified" card → info sheet with fare table version. |
| 2 | Ride Booking | `/tourist/book-ride` | `catalog.ridePlacesForTenant`, `rideRates.quote`, `bookings.createCharter` | D-03 | ✏️ Private charter (2026-12-07): pickup and drop-off are **ride places**, priced per km from the Ride Rates card. Pickup = terminal or resort. "Book Ahead" limited to **next day** in the pilot. "Tour" type → opens Tour Packages. |
| 7 | Payment Checkout | `/tourist/checkout/[bookingId]` | `bookings.get`, `payments.startMock` | D-03 | ✏️ **Pay online only the booking fee (₱10)**; fare ₱50 shown as "Cash to driver". Button: "Pay ₱10 booking fee". "Cash to Driver" is not a fee method in the MVP. Credit balance applies first. Promo code → Phase 2. |
| 5 | Booking Confirmation | `/tourist/booking/[bookingId]` | `bookings.watch` (reactive) | D-03, D-05 | ✏️ Add states before "Confirmed": *Finding your driver* (rotation in progress). Show **trip code / QR** the driver scans. "Contact" → call button only (no chat). |
| 8 | Live Tracking | `/tourist/booking/[bookingId]/track` | `trips.driverLocation` (active trip only) | D-09 | ✏️ Driver location shown **only while the booking is active**. Distance/ETA approximate. Chat ⛔ (Phase 2 masked calling). |
| 16 | Trip in Progress | `/tourist/booking/[bookingId]/trip` | `trips.watch`, `trips.confirmOvertime` | D-05, D-07 | ✏️ Add **overtime confirmation** sheet ("Driver added 1 h — confirm?"). SOS button opens the SOS flow. Fare = package/fare, cash. |
| 17 | Post-Trip Rating | `/tourist/booking/[bookingId]/rate` | `reviews.create` | D-12 | ✏️ Tip ⛔ for MVP (no online money to drivers beyond fee share); optional text "Tips are given in cash". Add "Report a problem" link. |
| 6 | Trips | `/tourist/trips` (tab Trips; every kind of booking, 2026-12-15; `/tourist/bookings` opens it) | `myBookings.list`, `live.mine` | D-12 | ✅ **Upcoming:** what is happening now on top (a ride: Live map, Message), then unpaid bookings, then day by day. **Past:** one list by month with type filters; cancelled ones faded; Rate, then Book again. |
| 10 | Tour Packages | `/tourist/tours` | `catalog.tours`, `catalog.tourQuote` | D-07 | ✏️ Packages are **fixed per route** (TODA). "Customize" → reorder/remove stops within the package only. Group size → number of tricycles needed (capacity rule), not a price tier. Show cutoff time + overtime rate. |
| 4 | Spot Details | `/tourist/spots/[slug]` | `catalog.spot`, `reviews.forSpot` | D-03 | ✅ "Get a Ride" pre-fills destination; "Book a Tour" lists tours containing the spot. Entry fee shown as info only. |
| 14 | Explorer Map | `/tourist/map` | `catalog.mapPins` | D-03 | ✏️ **No live driver pins** (rotation, not proximity; location privacy). Show spots, resorts, terminal. "Go Now" → book ride to that spot. |
| 3 | Resort Browse | `/tourist/resorts` | `catalog.resorts` | D-08 | ✅ Verified / Pending / Unverified badges, "Inquiry Only" for non-verified. Add "Unverified" style. Ranking tier → rating. |
| 15 | Resort Amenities | `/tourist/resorts/[id]` | `resorts.get` | D-08 | ✅ Included/Paid amenities. "Guided TODA Tours" → links to Tours. "Airport shuttle" is the resort's own service (info only). |
| 11 | Resort Rooms | `/tourist/resorts/[id]/rooms` | `resorts.rooms`, `resortBookings.request` | D-08 | ✏️ "Select" → **Request booking** (pilot) with optional "Add driver pick-up". Non-verified → inquiry form. |
| 12 | Resort Reviews | `/tourist/resorts/[id]/reviews` | `reviews.forResort` | D-08 | ✅ Only guests with completed bookings can review (show "Verified stay"). "Helpful"/"Report" ✅. |
| 13 | Driver Profile | `/tourist/drivers/[id]` | `drivers.publicProfile` | D-12 | ✏️ "Request Ride with Ricardo" → **Rebook**: offered to him first only if checked in, otherwise normal rotation (needs TODA OK). No phone number shown. |
| 18 | Notifications | `/tourist/updates` (bell on Home; a tab for drivers and guides) | `notifications.mine` | D-03 | ✅ Tabs All/Bookings/Promotions/System. Promotions minimal in demo. |
| 19 | Profile & Settings | `/tourist/profile` (tab Account, every role) | `me.profile` | D-02 | ✏️ "Wallet Balance" → **"Credit"** (from cancellations/promos only); remove top-up "+" button. Add Emergency contacts, Language. Dark mode toggle hidden until dark tokens exist. |

## Driver (mobile)

| # | Draft | Route | Data | Task | Changes |
| --- | --- | --- | --- | --- | --- |
| 9 | TODA Driver Dashboard | `/driver` (tab Dashboard) | `queue.myPosition`, `offers.mine` (reactive) | D-05 | ✏️ **Biggest change.** No list of "Available Offers (3)" and no "km away": rotation gives **one offer at a time** with a **30 s countdown**, fare, destination and skips left. Online toggle = **check in to terminal** (QR). Show queue position. Tabs: Dashboard · Earnings · Trips · Profile (Chat ⛔). |

## Screens with no design yet (needed for the demo)

Designed in the same style by reusing the components below; listed with the task that needs them.

| Screen | Role | Task |
| --- | --- | --- |
| Sign in (phone + OTP) and demo role switch | All mobile | D-02 |
| Finding a driver (rotation in progress) | Tourist | D-03 |
| Trip code / QR display | Tourist | D-05 |
| SOS screen (share location, emergency numbers) | Tourist, driver | D-09 |
| Report a driver (category, text, photo) | Tourist | D-09 |
| Credit & cancellation details | Tourist | D-12 |
| Driver: offer takeover (full-screen 30 s) | Driver | D-05 |
| Driver: check-in (scan terminal QR) + queue position | Driver | D-05 |
| Driver: start / end trip (enter or scan code, confirm cash received) | Driver | D-05 |
| Driver: earnings & trips | Driver | D-05 |
| Driver: add time / extra stop | Driver | D-07 |
| Web consoles: resort, dispatcher, admin, LGU | Web | D-06, D-08, D-10, D-11 |
