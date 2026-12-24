# Google Play release

What the Play Console asks for, with the answers for Kadao. Rules checked on 2026-12-15 against Google's help pages; check again if the release slips.

## Order

1. Production server first. The phone app calls functions that must already be live, so release `sandbox` → `main` before building the app.
2. Owner steps below (account, Firebase, Clerk production, production settings).
3. `npx eas-cli build --platform android --profile production` (app bundle), only when the owner says "release the app".
4. Upload to **Internal testing**, check M-01 to M-10 in the [launch checklist](launch-checklist.md) on real phones, then Closed testing or Production.

## Owner steps

| # | Step | Why |
| --- | --- | --- |
| P-1 | Developer account: **personal**, created December 2026, so the 12-tester rule applies | A **personal** account made after 13 November 2023 must run a closed test with at least 12 testers for 14 days in a row before it can ask for production; that review is usually 7 days or less ([Google](https://support.google.com/googleplay/android-developer/answer/14151465)). The rule is written for personal accounts only. An **organization** account needs a D-U-N-S number, which can take up to 30 days to get |
| P-2 | Firebase project with an Android app `ph.kadao.app`; `google-services.json` in the app and the FCM V1 key uploaded with `npx eas-cli credentials` | Without it no phone alert arrives on Android, so drivers miss offers while the app is closed |
| P-3 | Clerk production: Native API on, `ph.kadao.app` registered, `kadao://sso-callback` allowed (R-16) | Without it nobody can sign in with the website's account |
| P-4 | Publish production fees, operations settings and ride rates (R-01) | Reviewers and tourists cannot book until then; `/healthz` says `setup_required` |
| P-5 | Sign-ins for Google's reviewers: `google_review_tourist`, `_driver`, `_guide`, `_resort`, `_restaurant`, made with `npx convex run reviewAccounts:setup` (see `packages/backend/convex/reviewAccounts.ts`). They live in their own town (`store-review`) with sample listings, so a reviewer never reaches a real customer or business. Running it again sets new passwords; `reviewAccounts:suspend` turns them off. Passwords go only in the Play Console, never in the repo. Never give out a staff login: tell Google that the staff screens are internal | Sign-in details form. The sign-in must work without a code sent to somebody's email, for every type of user |
| P-6 | 30-second video for background location, on an Android phone | Location permission form (below) |

## Store listing

- **App name:** Kadao
- **Pictures:** `docs/marketing/play-store` (icon 512, banner 1024 × 500, six phone pictures 1080 × 1920), made on 2026-12-23 from build 15 against kadao.app. No customer names and no close-ups of businesses' own photos. Take `phone-5-ride` again when bookings open: its button now says "Remind me when a ride is available". Six foldable pictures (`fold-*`: two 1:1, two 4:3, two 10:16) were made on 2026-12-24 on an Android emulator with the staging data; sample ratings are left out.
- **Category:** Travel & Local
- **Short description (80 max):** Rides, stays, food and local guides in Bolinao, Pangasinan, in one app.
- **Contact:** support@kadao.app, https://kadao.app
- **Privacy policy:** https://kadao.app/privacy
- **Account deletion URL:** https://kadao.app/delete-account

**Full description**

> Kadao is the local travel app for Bolinao, Pangasinan.
>
> • Book a private ride. See the price before you book and pay online.
> • Find resorts, transients and rooms, and ask for your dates.
> • Order ahead from local restaurants.
> • Find local guides certified by the town.
> • Discover beaches, falls and other places to see, and plan your trip.
> • Follow your driver on the map and chat about your booking.
> • Use SOS during a trip to alert Kadao and your emergency contact.
>
> Drivers, guides, resorts and restaurants use the same app to receive bookings.
>
> Location: the app collects the location of drivers to show the passenger where the driver is during a ride, even when the app is closed or not in use. It starts when the driver has a ride and stops when the ride ends. Passengers share their location only when they choose to.
>
> Some services may not be available yet in your area.

The location paragraph must stay: Google wants the explanation in the app, the store description and the website.

## Declarations

**Ads:** none. **Target age:** 18 and over (people pay online and meet drivers). **News, health, finance, government app:** no. Kadao is not an app of the LGU, so never write "official".

**Payments:** rides, stays, food and tours are services used outside the app, so Google Play billing is not used.

**Background location** (driver's live position)
- Feature: the passenger sees the driver coming and during the ride, while the driver uses Maps or the screen is off.
- Video, 30 seconds or less, on an Android phone: driver opens a booked ride → Kadao's explanation → Continue → the phone's question → "Allow all the time" → switch to Maps → the passenger's phone shows the driver moving.

**Foreground service, type location:** the same feature. The notice "Kadao is sharing your location" shows while it runs; it ends with the ride.

**User content:** booking chats can be reported and the person blocked in the chat; staff review reports. Visitor photos are checked before they are public.

## Data safety

Encrypted in transit: yes. People can ask for deletion: yes (in the app and at the URL above). Data is not sold and not used for ads.

| Data | Collected | Shared | Needed | Why |
| --- | --- | --- | --- | --- |
| Name, email, phone number | Yes | With the driver, guide or business of the booking | Required | Account, bookings |
| User ID | Yes | No | Required | Account |
| Address (delivery, profile) | Yes | With the restaurant of an order | Optional | Delivery |
| Precise and approximate location | Yes | With the other side of the ride; SOS | Optional for tourists | App functionality, safety |
| Purchase history | Yes | No | Required | Bookings, receipts |
| Payment info | Wallet number for refunds and pay, and payment screenshots | No | Optional | Refunds, payouts |
| In-app messages | Yes | With the other side of the booking | Optional | Booking chat |
| Photos | Yes | Public only for approved visitor photos | Optional | Profile, reports, claims, place photos |
| Files (license, permits) | Yes | No | Only to work with Kadao | Checking partners |
| Other user content (reviews, reports) | Yes | Reviews are public | Optional | Reviews, safety |
| Device ID (push token) | Yes | No | Optional | Booking alerts |

Google does not count a transfer to a company that only processes data for Kadao (hosting, sign-in, email) as sharing. The owner confirms this table before sending it.
