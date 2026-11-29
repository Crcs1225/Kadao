# Design implementation plan

Owner: @Marc · Status: Proposed · Last reviewed: 2026-11-28
Inputs: [design-system.md](design-system.md), [screens.md](screens.md), 19 drafts in [drafts/](drafts/).
Fits inside the demo sprint ([phase-0-demo-mvp.md](../roadmap/phase-0-demo-mvp.md)), 30 Nov – 18 Dec 2026.

## 1. Approach

The drafts are HTML + Tailwind + Lucide icons. The fastest faithful port is **Tailwind classes on React Native**, so most class strings carry over almost as they are.

| Concern | Choice | Why |
| --- | --- | --- |
| Styling (mobile) | **NativeWind 5** (`5.0.0-rc.1` + `react-native-css` `3.1.0-rc.1`, Tailwind v4) | Same Tailwind 4.3 as `apps/web`, so one shared `theme.css`. Verified on SDK 58: Android + web bundles build. Needs `lightningcss@1.30.1` pinned at the repo root (newer versions fail with "failed to deserialize"). Move to the stable v5 when released. |
| Styling (web) | Tailwind v4 (already installed) | Same tokens via a shared `@theme` file |
| Shared tokens | New `packages/ui` with `theme.css` (`@theme` colors, radii, shadows, font) + `tokens.ts` (same values for JS: gradients, charts) | One source for mobile and web |
| Font | `@expo-google-fonts/plus-jakarta-sans` (400–800) on mobile; `next/font/google` on web | Matches design |
| Icons | `lucide-react-native` + `react-native-svg`; `lucide-react` on web | Same Lucide names as `lucide:*` in drafts |
| Gradients | `expo-linear-gradient` (`custom-gradient-ride`, `custom-gradient-resort`, image overlays) | RN has no CSS gradients |
| Blur chips | `expo-blur` (`backdrop-blur` badges) | |
| Images | `expo-image`; spot photos **bundled** in `apps/mobile/assets/spots/` | Offline, no hotlinking |
| Avatars | Initials avatar component; optional `@dicebear/core` rendered **locally** | Never send names to an external API |
| Maps | `expo-maps` (SDK 58) for Explorer and Live Tracking; static fallback image if no key | Spike in UI-4 |
| Tap feedback | `Pressable` + Reanimated scale 0.98 | `active:scale-[0.98]` |
| Navigation | Expo Router `Tabs` with a custom `BottomNav` tab bar | Matches BottomNavigation component |
| Backend data | Convex React hooks (`useQuery`, `useMutation`) from `@kadao/backend` | Live updates for booking/offer status |

## 2. Code layout

```
packages/ui/
  theme.css            @theme { --color-primary:#3A86FF; --color-accent:#BDB2FF; --color-pink:#FFD6E0;
                                --color-cream:#FFF4F4; --radius-card:24px; --radius-section:32px; ... }
  tokens.ts            same values for JS (gradients, shadows)
apps/mobile/src/
  app/
    _layout.tsx                    fonts, ConvexProvider, safe area
    index.tsx                      redirect by role (demo role switch)
    sign-in.tsx
    tourist/(tabs)/_layout.tsx     BottomNav: Home · Trips · Updates · SOS
    tourist/(tabs)/index.tsx       01 Home
    tourist/(tabs)/trips.tsx       06 Trip History
    tourist/(tabs)/updates.tsx     18 Notifications
    tourist/(tabs)/sos.tsx         SOS (new)
    tourist/book-ride.tsx          02
    tourist/tours.tsx              10
    tourist/map.tsx                14
    tourist/profile.tsx            19
    tourist/spots/[slug].tsx       04
    tourist/checkout/[bookingId].tsx          07
    tourist/booking/[bookingId]/index.tsx     05 (+ finding driver, trip code)
    tourist/booking/[bookingId]/track.tsx     08
    tourist/booking/[bookingId]/trip.tsx      16
    tourist/booking/[bookingId]/rate.tsx      17
    tourist/resorts/index.tsx      03
    tourist/resorts/[id]/index.tsx 15
    tourist/resorts/[id]/rooms.tsx 11
    tourist/resorts/[id]/reviews.tsx 12
    tourist/drivers/[id].tsx       13
    driver/(tabs)/_layout.tsx      Dashboard · Earnings · Trips · Profile
    driver/(tabs)/index.tsx        09 (adapted: queue + single offer)
    driver/offer/[offerId].tsx     full-screen 30 s offer (new)
    driver/trip/[bookingId].tsx    start/end by code (new)
  components/ui/                   primitives (below)
  features/<feature>/              screens and feature components: booking (FareBreakdown), dispatch (OfferSheet)…
  lib/convex.ts                    client + hooks
```

## 3. Component library (build once, used by all 19 screens)

| Component | Variants / props | Used on (draft #) |
| --- | --- | --- |
| `Screen` | safe-area, cream background, scroll, sticky footer slot | all |
| `Header` | back button, title, right action (share, heart, more) | 2–8, 10–17 |
| `BottomNav` | `activeItem`: home, trips, updates, sos (SOS red) | 1, 2, 4, 6 |
| `Card` | white / cream, radius 24/28/32, soft shadow, pressable scale | all |
| `GradientCard` | `ride` (blue→purple), `resort` (pink→cream) | 1 |
| `Button` | primary, secondary (cream), outline, danger, ghost; ≥ 44 px; loading | all |
| `Chip` / `FilterTabs` | selected / unselected, horizontal scroll | 3, 6, 10, 12, 18 |
| `SegmentedControl` | trip type Standard / Tour | 2 |
| `Badge` | verified (blue + shield), pending (amber), unverified (gray), success (emerald), status pills | 3, 5, 6, 9, 13 |
| `RatingStars` + `RatingPill` | value, count, size | 1, 3, 4, 12, 13, 17 |
| `RatingBreakdown` | 5→1 bars with % | 12 |
| `Avatar` | image or initials; verified ring | 4, 5, 9, 12, 13 |
| `Input` / `LocationInput` | soft cream, focus ring, leading icon | 2, 7, 14, 17 |
| `FareBreakdown` | TODA fare (cash), booking fee (online), total; versions note | 2, 5, 7 |
| `PaymentMethodRow` | GCash, Maya (selected/disabled) | 7 |
| `SectionHeader` | title + "View all" | 1, 4, 18 |
| `SpotCard` | photo, rating pill, gradient caption | 1, 14 |
| `ResortCard` | photo, tier badge, price range, tags, CTA (View / Inquiry) | 3 |
| `RoomCard` | capacity, size, rate, availability warning | 11 |
| `AmenityRow` | icon, title, description, Included/Paid/Premium | 15 |
| `DriverCard` | photo, verified, plate, rating, trips, call | 5, 8, 13, 16 |
| `TripCard` | type, date, status, route, driver, actions | 6 |
| `TimelineStops` | pickup → stops → destination | 2, 6, 16 |
| `OfferCard` (new) | destination, fare, fee share, countdown ring, Accept/Decline, skips left | 9 |
| `CountdownRing` (new) | seconds from server `expiresAt` | 9, driver offer |
| `NotificationItem` | icon by type, unread dot, time | 18 |
| `SettingsRow` | icon, label, chevron / switch | 19 |
| `SOSButton` | header pill (red) + full screen | 8, 16 |
| `EmptyState`, `Skeleton`, `Toast` | | all |

## 4. Work plan (inside the demo sprint)

| Step | When | Deliverable | Demo task |
| --- | --- | --- | --- |
| **UI-0** Foundation spike ✅ | Mon 30 Nov | NativeWind 5 working with Expo SDK 58 on Android + web; `packages/ui/theme.css`; font + Lucide loaded | D-02 |
| **UI-1** Primitives ✅ | 30 Nov – 2 Dec | `Screen`, `Header`, `BottomNav`, `Card`, `GradientCard`, `Button`, `Chip`, `Badge`, `Input`, `Avatar`, `RatingPill`, `FareBreakdown`; a hidden `/dev/ui` gallery screen | D-02 |
| **UI-2** Booking core ✅ | 2 – 4 Dec | 01 Home, 02 Ride Booking, 07 Checkout (fee-only), 05 Confirmation (+ finding driver + trip code), 06 Trip History — plus 18 Notifications, 19 Profile (Credit) and a basic SOS tab | D-03 |
| **UI-3** Driver + live trip | 7 – 11 Dec | 09 Driver Dashboard (adapted), offer takeover, check-in, start/end trip; 16 Trip in Progress; 08 Live Tracking (static map fallback) | D-04, D-05 |
| **UI-4** Explore + resorts + tours | 14 – 16 Dec | 04 Spot, 14 Map (no driver pins), 03/15/11/12 Resorts, 10 Tours, 13 Driver Profile | D-07, D-08 |
| **UI-5** Feedback, safety, profile | 16 – 17 Dec | 17 Rating (no tip), 18 Notifications, 19 Profile (Credit), SOS, Report | D-09, D-12 |
| **UI-6** Web consoles restyle | 17 – 18 Dec | Apply tokens/font to `apps/web` consoles (no drafts — same system) | D-06, D-10, D-11 |

## 5. Backend additions the designs need

The current Convex schema covers bookings and queue. The drafts also need:

| Field / table | For |
| --- | --- |
| `destinations`: description, photos, rating, reviewCount, openHours, entryFee, category, lat/lng, featured | Home, Spot Details, Map |
| `resorts`: photos, location label, distance, priceMin/Max, tags, amenities (title, description, icon, `included\|paid\|premium`) | Resort Browse, Amenities |
| `rooms`: sizeSqm, features, unitsAvailable | Rooms |
| `spotReviews`, `resortReviews` (+ helpful count, photos) | Spot, Resort Reviews |
| `drivers`: vehicleDescription (e.g. "Blue Tricycle"), photo, yearsActive, tripCount | Driver cards, profile |
| `tours`: durationHours, tag ("Most Popular"), description, capacity per tricycle | Tour Packages |
| `notifications` (type, title, body, readAt, bookingId) | Updates tab |
| `profiles`: email, avatar, emergencyContacts | Profile, SOS |

These are added to `packages/backend/convex/schema.ts` and the seed as each UI step needs them.

## 6. Design decisions that need your OK

The drafts differ from the agreed business rules in these places. The plan above follows the **business rules**; tell me if you want any changed.

| # | Draft shows | Business rule | Plan |
| --- | --- | --- | --- |
| 1 | Driver sees a list of offers with distance and picks one | Rotation: one offer at a time, 30 s, no proximity | Single offer card + countdown + queue position |
| 2 | Checkout "Confirm & Pay ₱60" + "Cash to Driver" | Fee online, fare cash | "Pay ₱10 booking fee"; ₱50 labelled "Cash to driver" |
| 3 | Wallet balance ₱5,250 with "+" | No top-ups; credit only from cancellations/promos | "Credit" balance, no "+" |
| 4 | Tip ₱50/₱100/₱200 in app | Not in plan; online tips = handling driver money | Removed for MVP; "tips in cash" note |
| 5 | Driver pins on the Explorer map | Location only during active trips; no proximity dispatch | Spots, resorts, terminal only |
| 6 | Chat with driver | Not in MVP (masked calling Phase 2) | Call button only |
| 7 | "Request Ride with Ricardo" | Rotation fairness | Rebook rule pending TODA |
| 8 | Group size tiers on tours | Fixed package price per route | Group size → number of tricycles |
| 9 | Dark mode toggle | No dark tokens in design system | Hidden until dark palette is designed |

## 7. Acceptance criteria (UI)

- **UI-AC-1** Each implemented screen matches its draft side by side at 390 × 844 (colors, radii, font, spacing within ±4 px), except the approved changes in §6.
- **UI-AC-2** All touch targets ≥ 44 px; text contrast ≥ 4.5:1 on white and cream (the soft pink is never used for text).
- **UI-AC-3** Fonts and spot images work in airplane mode (bundled).
- **UI-AC-4** Works on a low-end Android phone (≤ 3 GB RAM): Home renders < 2 s after launch from warm start; scrolling has no visible jank.
- **UI-AC-5** Money values always come from Convex (server quote); no hard-coded peso amounts in screens.
- **UI-AC-6** Tokens defined once in `packages/ui`; no raw hex colors in app code (lint rule).

**Test cases**
- TC-UI-01 [manual] Side-by-side screenshot review of every screen vs its draft.
- TC-UI-02 [auto] Lint fails on `#[0-9A-Fa-f]{6}` in `apps/*/src` outside `packages/ui`.
- TC-UI-03 [auto] Component render tests for `FareBreakdown` (fee online / fare cash labels) and `OfferCard` (countdown from `expiresAt`).
- TC-UI-04 [field] Driver dashboard readable in direct sunlight; 5 drivers can accept/decline correctly within 30 s.
