# Glossary

Use these words in code, UI copy and docs. If a term is missing, add it here first.

| Term | Meaning | In code |
| --- | --- | --- |
| **TODA** | Tricycle Operators and Drivers' Association. Since 2026-12-07 Kadao has **no TODA partnership**: its fares are only a price reference. Only leftovers remain in code: the role id `toda_dispatcher` (shown as "Dispatcher"), and the unused `fareTables` and `todaMemberNo`. | — |
| **Private charter (arkila)** | Every ride since 2026-12-07: the vehicle and driver for one party only, at Kadao's price, paid in full online. Trip types `one_way`, `two_way`, `half_day`, `whole_day`. | `booking.charter`, `quote.prepaid` |
| **Rate card** | Kadao's ride prices per vehicle (base fare and km, per km, minimum, waiting, packages, overtime, extra km), versioned, published by the Super Admin. | `rideRates`, `RateCard` |
| **Independent driver** | A driver under contract with Kadao (license and OR/CR checked), not through a TODA. | `driver.licenseNo`, `termsAcceptedAt` |
| **LGU** | Local Government Unit (municipal hall). Approves fares/fees and the pilot; read-only viewer role. | `lgu_viewer` |
| **Tenant** | A municipality. Every record belongs to exactly one. Bolinao is the first. | `TenantConfig`, `tenant_id` |
| **Dispatch area** | The town's one hidden record the turn orders belong to, created automatically. Shown to people as the town center; code still calls it a terminal. | `terminals`, `dispatchAreaFor` |
| **Go online / offline** | How a driver says they are ready for rides due now. Replaced checking in at a terminal (2026-12-09). | `dispatch.goOnline` |
| **Pay week, payday** | Monday to Sunday, Manila time; Kadao pays it the Monday after. | `payWeekStart`, `nextPayday` |
| **Driver papers** | The license and OR/CR expiry dates an admin recorded. | `driver.papers` |
| **Affiliated driver** | A driver approved to receive app bookings. Only they are in the app queue. | `driver.status = 'approved'` |
| **Rotation** | Turn-based order for offers. Separate rotations for rides, tours and advance bookings. | `Rotation` |
| **Offer** | A booking presented to one driver with a 30-second accept window. | `Offer` |
| **Free skip** | A decline that keeps the driver's turn. Limited per day. | `freeSkipsPerDay` |
| **Assisted mode** | A dispatcher accepts an offer on behalf of a driver by call or SMS. | `offer:respond_for_driver` |
| **TODA fare** | Older: the approved fare for a destination, paid in **cash** to the driver. Replaced by the rate card for new rides. | `FareEntry.fare` |
| **Booking fee** | Flat platform fee, paid **online**. Split between driver and platform. | `fees.bookingFee` |
| **Arkila** | Hiring a vehicle and driver for you only: every ride is one (private charter). | `bookings.charter` |
| **Suggested route** | A former tour package: a list of stops booked as a half-day or whole-day ride (decided 2026-12-11). Tour packages are no longer sold; the ones booked before are `BookingKind = 'tour'`. | `tours`, `routeTrip()`, `bookings.tourId` on a ride |
| **Guide fee** | Kadao's booking fee on a guided tour, paid online once the guide accepts; the guide's price stays cash. | `guideFees.ts`, `guideBookings.fee` |
| **Service fee** | Kadao's fee on a booking: the higher of the service's flat fee and its percent of what is booked. | `serviceFee()` |
| **Strike** | A booking a partner let down: cancelled after accepting, unanswered, or not fulfilled. By default 3 in 30 days alert the admins (town settings `partners.*`); an admin may excuse one with a reason. | `partnerStrikes`, `lib/reliability.ts`, `reliability.excuse` |
| **Payable** | Anything paid online: a ride, a stay deposit, a pre-order, an event deposit, a guide fee. One entry each in `lib/payables.ts`. | `PAYABLES`, `manualPaymentSubject` |
| **Payout business** | Anyone Kadao pays out to through Payouts: a restaurant, a resort, or a guide (their share of late-cancelled tours). | `Business`, `lib/payoutAccount.ts` |
| **Cutoff time** | Time a tour ends before overtime applies (example 5 pm). | `tours.cutoffTime` |
| **Overtime** | Per-hour charge after cutoff, plus a return fee for far spots. Confirmed in app. | `overtimeCharge()` |
| **Deposit** | ~30% paid online on advance bookings; applied or kept by cancellation rules. | `depositPercent` |
| **Credit** | In-app balance from promos, approved refunds and cancellations the tourist chose to take as credit (a cancelled fee goes back to GCash or Maya by default). Never bought. | `LedgerEntry` |
| **Verification tier** | Resort trust level: `verified`, `pending`, `unverified`. Travellers see no label on an unverified place (2026-12-16); admins and the LGU do. Only verified can book online. | `VerificationTier` |
| **Fare table version** | An immutable, dated set of fares. Only LGU-approved versions are in force. | `FareTableVersion` |
| **Trip code** | Short code / QR the tourist shows to start or end a trip offline. | `trip_code` |
| **Pre-order** | A restaurant booking with pax, date, time and dishes, paid in full online (items total + flat booking fee) through the gateway's split payment. The restaurant keeps the meal on a no-show after it started preparing. | `restaurantOrders` (P2-13) |
| **Sub-account** | A restaurant's account under Kadao's payment-gateway account. The gateway holds the restaurant's share of each order and pays it out to the restaurant's GCash, Maya or bank account. Kadao never holds meal money. | P2-13, P2-15 |
| **Refund claim** | A customer's request for money back on a served restaurant order, with photo proof. The restaurant refunds (to the original payment method, or in person) or declines; a decline can be escalated to the admin. | `restaurantClaims` (P2-14) |
| **Free listing** | A business's profile and bookings on Kadao, free of charge. Booking fees or commissions still apply. | `plan = free` (P2-16) |
| **Kadao Business** | The monthly subscription that unlocks the business tools (CRM, opt-in promos, reports). First months free at launch. | `plan = business` (P2-16) |
| **Centavos** | All money is integer centavos. ₱1 = 100. | `Centavos` |
| **Super admin** | Admin with the data console: browses every table (personal fields hidden until revealed), edits only reference data. Granted only by a server command. | `super_admin` |
| **Activity log** | Append-only record of admin and system actions (who, what, before/after). Shown to admins at `/admin/activity`. | `auditLog`, `audit()` |
| **Net booking fees** | Booking fees (and deposits) charged online, with credit or by a resort, minus those refunded (to the original method or to credit). Kadao's sales. Cash fares are never sales. | `SalesTotals.netFees` |
| **Kadao revenue** | Kadao's part of the fee once a trip is completed (or the tourist did not show), plus fees kept on cancelled resort pick-ups. | `SalesTotals.platformRevenue`, `saleRevenue()` |
| **Cash-out** | Paying a customer's in-app credit back in cash to their own GCash, Maya or bank account. For now sent by hand; staff record the transfer reference. | `refundRequests`, `debit_cash_refund` |
| **Refund to send back** | A QR payment that staff return by hand to the customer's GCash or Maya, open until the transfer reference is recorded. | `refundTransfers` |
| **Closed request** | A stay or guide request nobody answered within a day (or before it would start), or a booking the guide or place cancelled after accepting. The customer reads why. Different from a cancellation, which the customer asks for. | `closed`, `answerBy()` |
| **Notice** | News for one person: always in their Updates list, and also sent to the phone app, by SMS (rides) or by email. | `notifications`, `addNotification` |
| **Reference data** | Data with no money, fairness or trip rules: destinations, terminals, tours, resorts, rooms, restaurant listings, notifications. The only data the data console can change. | `data.ts` `TABLES` |
| **Free listing** | A resort or restaurant listed on Kadao before it is a partner (no owner account). Tourists reach it through its own Facebook, Instagram, website or phone, shown as tracked contact buttons (decided 2026-12-13). | `ownerId: null`, `facebookUrl`, `listingContacts` |
| **Listing lead** | One tourist opening a resort or restaurant page, or tapping one of its contact buttons, counted once a day per visitor and source, with where they came from (UTM tags, else the referring site). Shown on the admin Listing Leads page to win partners. | `listingLeads`, `leadSource` |
| **Bug report** | A problem in the app or website itself, sent by a signed-in tester from "Report a problem" (`/report-bug`), at most 5 a day per account. Status New, Checking, Fixed or Won't fix, with a reply. Not a **report**, which is about a driver or trip. Deleted 180 days after it is closed. | `bugReports` |
| **Listing inquiry** | A tourist asking Kadao to pass their name, number and dates to a free listing ("Ask Kadao to contact them for you"). Kadao emails the business when it can, or an admin forwards it; admins record Booked or Didn't book. Kept 180 days (decided 2026-12-14). | `listingInquiries` |
| **Saved ride** | A private ride a tourist chose while none could be booked (settings or rates not published, or no approved driver for the vehicle). Not a booking: no price, payment or driver. Kadao reminds them once when it can be booked (decided 2026-12-16). | `rideRequests` |
| **Share code** | A short random code per customer account, added as `ref` to the listing links they share, so visits from shared links are credited to them. Never the account id, name or phone (decided 2026-12-14). | `shareCodes`, `shareVisits`, `shareLink` |
| **Claim invite** | An invite that hands a free listing to its owner: on accepting, the account becomes the listing's owner and the listing keeps its leads. A listing that already has an owner cannot be claimed; only an admin moves a partner to another business (decided 2026-12-14). | `accountInvites.claim`, `attachClaim` |
| **Traffic we send** | What Kadao brought a business, guide or driver in a period: page views, visitors, contact taps, inquiries, customer shares, and bookings with their value, compared with the period before. Kept as daily rows; exported as CSV or a one-page report (decided 2026-12-14). | `trafficDays`, `traffic.table` |
| **Verified (badge)** | A partner whose papers Kadao checked and that are current, shown with a blue badge. Resorts: business permit, payout account, a rated room. Restaurants: business permit or barangay business clearance, payout account, 5 menu items. Guides: LGU certificate and rates. Drivers: license and OR/CR; boats: a boat paper and an ID. Until then the partner is **Pending**: listed and bookable, without the badge (changed 2026-12-17; drivers and boats still need their papers to be approved). An expired paper makes the partner Pending again. | `verification.mine`, `restaurantPaperValid`, `restaurantPermits` |
| **Kadao Trusted** | A Verified partner with at least 2 approved extra papers that have not expired (resorts: DOT, DTI/SEC, BIR 2303, fire safety, sanitary permit; restaurants: sanitary permit, DTI/SEC, BIR 2303, fire safety; guides: DOT, first aid, NBI; drivers and boats: NBI or police clearance, MARINA papers, first aid). Gold badge, first in lists, "Recommended by Kadao". Ends on its own when fewer than 2 are valid (decided 2026-12-14). | `partnerPapers`, `trustedUntil`, `trust.ts` |
| **Partner traffic card** | A partner's own "Traffic Kadao sent you" numbers for the last 30 days on their dashboard, and a short summary on the 1st of each month (in Updates, and by email inside the budget) (decided 2026-12-14). | `traffic.mine`, `traffic.sendMonthly` |
| **Did you stay?** | A notice to the signed-in tourist the day after an inquiry's dates. Yes marks the inquiry Booked (not confirmed until an admin sets its status), No marks Didn't book. Guests who sent an inquiry without an account are not asked (decided 2026-12-14). | `listingInquiries.askDidYouStay`, `answerStay` |
| **Email budget** | The daily and monthly limits on emails Kadao sends through Resend, set on Platform Health. Invites and sign-in codes always go; notices and inquiries wait at the limit (decided 2026-12-14). | `emailBudget`, `sendCountedEmail` |
| **Blog post** | A story on the public blog (`/blog`) about the town: trivia, history, places, food, stays or tips, with its sources. A draft until an admin with `content:edit` publishes it; up to 3 featured posts show first (decided 2026-12-14). | `blogPosts`, `blogBodies`, `api.blog` |
| **Partner sign-up** | Only travellers create their own account. Drivers, boat operators, guides and businesses apply on the Partners page; Kadao makes their account (decided 2026-12-13). | `partnerLeads`, `/partners#request` |
