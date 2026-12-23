# Kadao - Complete Design System

Owner: @Marc · Status: Accepted · Source: Superdesign project `8507713d-2f41-4da8-b948-de7576114410` · Stored: 2026-11-28
Implementation plan: [implementation-plan.md](implementation-plan.md) · Screen inventory: [screens.md](screens.md) · Draft HTML snapshots: [drafts/](drafts/)

## Overview
A modern, happy, and minimal travel booking app for Bolinao, Philippines featuring TODA ride/tour bookings, resort reservations, real-time tracking, and traveler community features.

## Color Palette
- **Primary**: #3A86FF (Vibrant Blue)
- **Accent**: #BDB2FF (Soft Purple)
- **Soft Pink**: #FFD6E0 (Light Pink)
- **Background**: #FFF4F4 (Off-White) in the phone app and emails; **#F8FAFC** on the website (since 2026-12-24, `globals.css` sets `--color-cream`): plain, no pink tint, no gradients, no colored glow

## Typography
- **Font Family**: Plus Jakarta Sans (Google Fonts)
- **Font Weights**: 400, 500, 600, 700, 800
- **Headings**: Font weight 700-800 (bold, extrabold), tracking-tight for 1.2-2xl sizes
- **Body**: Font weight 400-500, text-sm/xs for descriptions
- **UI Labels**: Font weight 600-700, uppercase with tracking-wider/widest

## Design Tokens & Spacing
- **Rounded Corners**: 24px-32px for major containers, 11px-16px for inputs/buttons
- **Card Radius**: 24px-28px standard, 32px for major sections
- **Shadows**: Soft shadows with blue tint (0 4px 15px rgba(0,0,0,0.04)) for depth
- **Padding**: 4px/6px minimum, 24px-32px for sections
- **Button Height**: 44px+ for touch targets (accessibility)

## Component Library

### Bottom Navigation Bar
```html
<nav class="shrink-0 bg-white border-t border-gray-100 px-6 pb-[34px] pt-4 flex justify-between items-center">
  <a id="nav-home" :href="homeHref" class="flex flex-col items-center gap-1 transition-colors" :class="activeItem === 'home' ? 'text-[#3A86FF]' : 'text-gray-400'">
    <iconify-icon icon="lucide:home" class="text-2xl"></iconify-icon>
    <span class="text-[10px] uppercase tracking-wider" :class="activeItem === 'home' ? 'font-bold' : 'font-medium'">Home</span>
  </a>
  <a id="nav-trips" :href="tripsHref" class="flex flex-col items-center gap-1 transition-colors" :class="activeItem === 'trips' ? 'text-[#3A86FF]' : 'text-gray-400'">
    <iconify-icon icon="lucide:briefcase" class="text-2xl"></iconify-icon>
    <span class="text-[10px] uppercase tracking-wider" :class="activeItem === 'trips' ? 'font-bold' : 'font-medium'">Trips</span>
  </a>
  <a id="nav-notifications" :href="updatesHref" class="flex flex-col items-center gap-1 transition-colors" :class="activeItem === 'updates' ? 'text-[#3A86FF]' : 'text-gray-400'">
    <iconify-icon icon="lucide:bell" class="text-2xl"></iconify-icon>
    <span class="text-[10px] uppercase tracking-wider" :class="activeItem === 'updates' ? 'font-bold' : 'font-medium'">Updates</span>
  </a>
  <a id="nav-sos" :href="sosHref" class="flex flex-col items-center gap-1 transition-colors" :class="activeItem === 'sos' ? 'text-red-600' : 'text-red-400'">
    <iconify-icon icon="lucide:alert-circle" class="text-2xl"></iconify-icon>
    <span class="text-[10px] uppercase tracking-wider" :class="activeItem === 'sos' ? 'font-bold' : 'font-medium'">SOS</span>
  </a>
</nav>
```
**Component ID**: 1deba8aa-e2e3-4358-bfcc-ad2652ba3cbd (BottomNavigation)
**Props**: activeItem (string), homeHref, tripsHref, updatesHref, sosHref (all strings)

### CTA Gradients
```css
.custom-gradient-ride {
  background: linear-gradient(135deg, #3A86FF 0%, #BDB2FF 100%);
}

.custom-gradient-resort {
  background: linear-gradient(135deg, #FFD6E0 0%, #FFF4F4 100%);
}
```

### Input Fields
- **Style**: Soft background (#FFF4F4), no border by default
- **Focus**: 2px ring with #3A86FF/20 opacity, border-transparent
- **Radius**: 20px-24px for rounded appearance
- **Padding**: py-3-4, px-4

### Card Patterns
- **Standard Card**: bg-white, border-gray-100 (1px), rounded-[24px]-[28px]
- **Shadow**: 0 4px 15px -3px rgba(0,0,0,0.04)
- **Active State**: scale(0.98) on active/tap

## Page Structure

### Mobile Layout
- **Safe Area**: 14px top (pt-14), 6px horizontal (px-6)
- **Bottom Nav**: pb-[34px] for safe area on iOS
- **Header**: Minimal, back button + title
- **Main**: flex-1 overflow-y-auto
- **Footer**: Sticky on bottom, border-top

> Implementation note: `pt-14` / `px-6` are Tailwind units (56 px / 24 px). On native, use real safe-area insets instead of fixed padding.

### Common Sections
1. **Hero/Banner**: Image with gradient overlay, -mt-12 to overlap into content
2. **Info Cards**: bg-[#FFF4F4] for secondary info, white for primary
3. **Action Cards**: Interactive cards with icons + text + CTA
4. **Status Indicators**: Colored badges (blue for primary, emerald for success, amber for pending)

## Interaction Patterns
- **Tap Feedback**: active:scale-[0.98] transition-all
- **Hover State**: subtle background change or opacity
- **Transitions**: 0.2s ease for smooth movements
- **Icons**: Lucide icons (via iconify-icon), sized 16-24px for UI
- **Confirmations (web)**: never `window.confirm` or `window.alert`. Use `useConfirm()` from `components/ui/confirm-dialog.tsx` (`await confirm({ title, body, confirmLabel, danger })`); `cancelLabel: null` makes a one-button notice. Native dialogs look unstyled on phones and some in-app browsers block them.
- **Errors and missing pages (web)**: `app/error.tsx`, `app/not-found.tsx` and `app/global-error.tsx` show the Kadao error screen; error codes always go through `errorText()` (every backend code has a message, checked by `apps/web/src/lib/errors.test.ts`).

## Website components: shadcn/ui (2026-12-11)

The website builds its screens from shadcn/ui pieces in `apps/web/src/components/ui` (`components.json`), in Kadao's palette: shadcn's color names point at Kadao's tokens in `globals.css`. `accent` (purple) and `muted` (gray text) keep Kadao's meaning, so the shadcn pieces use cream for hovers. Add more with `npx shadcn@<version> add <name>` from `apps/web`, then check its imports use `@/lib/cn` and its borders `border-line`.

| Need | Use |
| --- | --- |
| Buttons | `Button` (`variant`: default, outline, destructive, soft, secondary, ghost, link; `size`: default, sm, lg for the tourist area, icon). Links that look like buttons: `btn.*` / `button.*`, which are `buttonVariants` |
| Fields | `Input`, `Textarea`, `NativeSelect` (a real select; `wrapperClassName` sizes it), `Label` |
| Status | `Pill` (a `Badge` in a Kadao tone), `Alert` for errors |
| Boxes | `Card`, `Section`, `Table` and its parts |
| Dialogs | `Modal` (opened with `ref.current?.showModal()` or `defaultOpen`), `AdminDialog`, `useConfirm()` (an AlertDialog), `Sheet` (phone menu, cart) |
| Choosing | `Choices` / `Choice` (a ToggleGroup: filters, periods), `Tabs`, `RadioGroup`, `Checkbox`, `Switch` (on/off settings), `InputOTP` (sign-in codes) |
| Showing | `Avatar` (initials), `Progress`, `Collapsible` (fold-outs), `DropdownMenu` (row actions), `Tooltip` (icon-only buttons; `TooltipProvider` is in the root layout), `Breadcrumb`, `Empty`, `Separator` |
| Waiting | `Spinner` (in a pending button), `Skeleton` (`SkeletonRows`), Kadao’s own `Loading` and `PageLoading` |

Not used yet, and so not added: calendar (the stay picker uses react-day-picker 10, newer than shadcn’s calendar), sidebar (the consoles keep their own menus), popover, hover card, scroll area, accordion, kbd.

## Phone app components (2026-12-10)

Screens use the shared pieces in `apps/mobile/src/components/ui`; a screen does not make its own version of one.

| Need | Use |
| --- | --- |
| Bottom menu | `BottomNav`. Five places per role, SOS fourth, Account last. Tourist: Home, Explore, Bookings. Driver: Home, Earnings, Updates. Guide: Home, Calendar, Updates |
| Page top | `TabHeader` (page in the menu), `Header` (with back), `LargeTitleScreen` (Profile, Account and the work apps). No sun or wave art (decided 2026-12-23) |
| Page background | Plain cream, no gradient. Color comes from cards and icons. Bars that stay while the page scrolls are solid white |
| Filters | `ChipRow`: one line that slides sideways, never several rows |
| Label and amount | `SummaryRow`: the label wraps, the amount never leaves the card |
| Search | `SearchBar`; `SearchLink` only opens the page that searches |
| Calendar | `DateCalendarField` (`components/date-calendar`) to ask for a date: a month calendar that opens under its row; for dates far away (birthday, license) tap the title to choose the year, then the month. `MonthCalendar` (one day, a range, or what each day is) with `CalendarLegend` for availability |
| Forms | `Input` (`multiline` for long text), `DateCalendarField`, `TimeField` (`components/time-field`: the phone's own clock), `Stepper`, `Segmented`, `SelectRow`, `CodeInput`, `StarRating`. Dates and times always use these two, never a text box or a row of chips |
| Places and photos | `PhotoCard` (sideways row), `PlaceRow` (list), `Photo` (color and icon when there is no photo) |
| Buttons | `Button`, `TextButton`, `RoundButton` (header, with a count), `MenuRow` |
| Messages | `ErrorText`, `EmptyState`, `Loading`, `MessageScreen`; `Confetti` for good news |
| Motion | `Appear`, `Shake`, `Bobbing`. All stop when the phone asks for less motion |

**Colors are the website's** (`packages/ui`), never new ones. One per service (`TONE`): rides blue, stays pink, food amber, tours green, guides lavender. Balance on every page (decided 2026-12-23): about 70% cream and white, 20% lavender (boxes and icons, solid, never a gradient behind the page), 10% blue for what to tap and for the open tab (blue icon and label on a soft blue pill). Lavender is also the color of what belongs to no service: neutral menu rows, notes, back and round buttons, empty lists, and one box per page such as the services on Home.

## Aesthetic Direction
**Modern Minimalism with Happy Accents**
- Clean, generous whitespace
- Soft rounded forms throughout
- Brand colors used as highlights, not overwhelm
- Trust signals prominent (verification badges, ratings, review counts)
- Smooth shadows create depth without heaviness
- Clear hierarchy: data > actions > secondary info

## Assets & References
- **Logo**: Kadao (use project asset logo)
- **Imagery**: Real photos of Patar Beach, Bolinao Falls and other local attractions (Wikimedia Commons, credited on the About page; `apps/web/public/tour-stops`, shared by web and mobile)
- **Icons**: Lucide icon library (open-source, modern)
- **Avatars**: DiceBear API for user/driver profiles

> Implementation notes: bundle spot photos in the app (offline, no hotlinking; check Unsplash license per photo, replace with own photos before launch). Generate DiceBear avatars locally with `@dicebear/core` — never send user names to an external avatar API (privacy).

## How to Fetch Design HTML

Each design draft HTML can be fetched via a public GET endpoint (no auth required):

```
GET https://api.superdesign.dev/v1/design-drafts/{draftId}/html
```

Response: raw HTML (Content-Type: text/html). Snapshots fetched 2026-11-28 are in [drafts/](drafts/).

| # | Page | Draft ID | Snapshot |
| --- | --- | --- | --- |
| 1 | Home - Enhanced Navigation | `e4a6e592-22b9-4388-9a49-6c8ebc189c04` | [01-home](drafts/01-home.html) |
| 2 | Ride Booking | `8e19b13a-bdde-478a-8b27-3bde63d18086` | [02-ride-booking](drafts/02-ride-booking.html) |
| 3 | Resort Browse | `2ffcaed8-adfb-402a-9b27-c900d5acf1f4` | [03-resort-browse](drafts/03-resort-browse.html) |
| 4 | Spot Details - Patar Beach | `5f8afe79-e8dd-41c9-9baa-45f2b32b8551` | [04-spot-details](drafts/04-spot-details.html) |
| 5 | Booking Confirmation | `1588e2b7-68ba-4773-900c-9b7393eb3fff` | [05-booking-confirmation](drafts/05-booking-confirmation.html) |
| 6 | Trip History | `38a02f79-9659-46eb-af10-88f014869fa0` | [06-trip-history](drafts/06-trip-history.html) |
| 7 | Payment Checkout | `5fbfdfd1-05ab-4580-a87d-2d745a597b78` | [07-payment-checkout](drafts/07-payment-checkout.html) |
| 8 | Live Map Tracking | `d0e1ad8f-73c8-4d71-906d-c07cbf8deb79` | [08-live-tracking](drafts/08-live-tracking.html) |
| 9 | TODA Driver Dashboard | `df6b3ce8-44da-48f4-9f49-994097201f77` | [09-driver-dashboard](drafts/09-driver-dashboard.html) |
| 10 | Tour Package Builder | `501aa88c-fc32-4fda-a70a-892358e42ff8` | [10-tour-builder](drafts/10-tour-builder.html) |
| 11 | Resort Room Selection | `b44c688a-8665-4745-828f-8b218394884c` | [11-resort-rooms](drafts/11-resort-rooms.html) |
| 12 | Resort Ratings & Reviews Detail | `ee52d107-4e8e-47e5-8ea6-3e85a4d2487a` | [12-resort-reviews](drafts/12-resort-reviews.html) |
| 13 | Driver Profile & Ratings Details | `f730d302-3369-4b03-8439-40bfa9b7eb4a` | [13-driver-profile](drafts/13-driver-profile.html) |
| 14 | Bolinao Explorer Map View | `d588332c-5e77-44d5-939e-d2fbaa3de895` | [14-explorer-map](drafts/14-explorer-map.html) |
| 15 | Resort Amenities Detailed View | `e0937514-5e30-4847-99d3-fd4de03bee25` | [15-resort-amenities](drafts/15-resort-amenities.html) |
| 16 | Trip in Progress | `0b756981-ddb4-416c-912d-69a2c5b12d30` | [16-trip-in-progress](drafts/16-trip-in-progress.html) |
| 17 | Post-Trip Rating & Feedback | `20f88d69-bc0a-4759-b2eb-67bbc6821fc8` | [17-post-trip-rating](drafts/17-post-trip-rating.html) |
| 18 | Notification Center | `a7325cf7-d088-4d5c-a7bd-fea0d0689163` | [18-notifications](drafts/18-notifications.html) |
| 19 | User Profile & Settings | `14f81c5c-6bb6-4f4a-920d-3c3d16983502` | [19-profile-settings](drafts/19-profile-settings.html) |

To refresh a snapshot, re-fetch the endpoint and overwrite the file in `drafts/`.

**Round shapes that change color** (found on Android, 2026-12-23): give the shape a color in both states (`selected ? 'bg-primary' : 'bg-white'`, never `selected && 'bg-primary'`). Android forgets the round corners of a view that loses its color and gets it back.

**Food cart:** `CartFab` floats over Home, Explore and Restaurants while the cart has dishes. No cart in page headers.
