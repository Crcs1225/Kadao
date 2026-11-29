# Prompt: Kadao Console web UI (all pages)

Copy everything inside the block below into a UI generator (v0, Superdesign, Lovable, Claude).

```text
Design a complete web UI for "Kadao Console", the staff web app of Kadao, a local travel app.
The first town using it is Bolinao, Pangasinan, Philippines. Tourists book TODA tricycle rides and
tours in a separate mobile app. This web app is for staff only: TODA dispatchers, the admin, the
town government (LGU) viewer, resort owners and an accountant. Design every page listed below,
with realistic sample data, at desktop width (1280 px) and on a phone (375 px).

═══ BRAND AND STYLE ═══
Mood: modern minimalism with happy accents. Clean, generous whitespace, soft rounded shapes,
trustworthy. Brand colours are used as highlights. Data comes first, then actions, then
secondary info.

Colours (use them as design tokens):
- primary #3A86FF (vibrant blue), primary-soft #EAF2FF
- accent #BDB2FF (soft purple), pink #FFD6E0, cream #FFF4F4 (page background)
- ink #111827 (text), muted #6B7280, faint #9CA3AF, line #F3F4F6 (borders)
- success #059669 / soft #ECFDF5 · warning #D97706 / soft #FFFBEB · danger #DC2626 / soft #FEF2F2
- star #FACC15
- Brand gradient for highlight areas: linear-gradient(135deg, #3A86FF 0%, #BDB2FF 100%)

Typography: Plus Jakarta Sans (400–800). Page titles are 24 px, extrabold, tight tracking.
Section titles are bold. Small labels are uppercase with wide tracking, 600–700 weight.
Body text is 14 px.

Shapes: cards are white with a 1 px #F3F4F6 border, 24 px radius and the soft shadow
0 4px 15px -3px rgba(0,0,0,0.04). Inputs and buttons have a 16 px radius. Large sections have a
32 px radius. Primary buttons are solid #3A86FF with white bold text and the shadow
0 10px 20px -5px rgba(58,134,255,0.35). Also design outline, soft (primary-soft background,
blue text) and danger buttons.

Status pills: small rounded-full badges, tones primary, success, warning, danger and neutral
(cream background, muted text).

Icons: Lucide. Light mode is required; include a dark-mode variant if you can.

Accessibility: WCAG AA contrast, visible focus rings (2 px primary at 20% opacity), labels on
every input, semantic tables with header cells, keyboard-operable tabs and buttons, and live
counters announced politely. Touch targets are at least 44 px on the phone layout.

═══ DOMAIN RULES THE UI MUST SHOW CORRECTLY ═══
- Money is Philippine pesos (₱). The TODA fare is paid in CASH to the driver. Only the small
  booking fee (₱10 for rides) or the tour service fee (₱100) is paid online (GCash or Maya).
  Always label which is which.
- Fares and settings are versioned. A change creates a new version with an effective date and
  an LGU approval reference (ordinance or resolution number). Approved versions are never edited.
- Drivers get offers in strict rotation (a queue at the terminal). An offer lasts 30 s, with a
  live countdown. Each driver has 3 free skips per day.
- Privacy: staff see only a tourist's FIRST name. The LGU view never shows tourist names or
  contacts.
- Times are Asia/Manila. Dates are YYYY-MM-DD in tables, friendly format in sentences.
- Resort tiers: Verified (success), Permit pending (warning), Unverified (neutral).

═══ APP SHELL (every signed-in page) ═══
Desktop: a 240 px left sidebar with the Kadao wordmark at the top and links to the consoles this
role can open (TODA dispatcher, Admin, LGU viewer, Resort dashboard, Accountant). The active
link is highlighted. At the bottom: "Signed in as <name>", "Change password", "Sign out".
Main content is max-width 1024 px with 24 px padding on a cream background.
Phone: a top bar with the wordmark and a menu button that opens the sidebar as a drawer.
The admin can open Dispatcher, Admin and LGU. Each other role opens only its own console.

═══ PAGES ═══

1. Sign in (/sign-in), not signed in
Centered card on the cream background: small "Kadao" label, heading "Console sign in",
Username and Password fields (password show/hide toggle), and a full-width "Sign in" button,
disabled until both fields are filled and shown with a spinner while signing in.
Error alert examples: "Wrong username or password.", "Too many attempts. Wait a minute and try
again.", "Could not reach the server." Note on the card: "Staff accounts only. Tourists use the
Kadao app."
Optional variant for demos: a "Demo logins" list (dispatcher, admin, lgu, resort) that fills in
the username when clicked.

2. Home (/)
"Kadao", then "Welcome, Demo Admin." Below, a grid of cards (two columns on desktop), one per
console the user can open. Each card has a title, a one-line summary and an arrow:
- TODA dispatcher: "Live queue and assisted mode for drivers without smartphones."
- Admin: "Verification, fares, fees, queue rules, disputes and payouts."
- LGU viewer: "Read-only view of approved fares, permits, incidents and booking totals."
- Resort dashboard: "Listings, rooms and bookings for resort owners."
- Accountant: "Cash refund requests and payment references, nothing else."
Then the "Change password" link and the "Sign out" button.

3. Account: change password (/account)
Card: "Change password", Current password, New password, Confirm new password (each with a
show/hide toggle). Under the new password: a 4-step strength bar (Too weak / Weak / Fair /
Strong, coloured danger→warning→primary→success) and a checklist of rules (at least 10
characters, not your username or name, not a common password; "Both passwords match" appears
once confirm is typed). Submit "Change password".
Success state: "Password changed. Other sessions were signed out."
Error examples: "The current password is wrong.", "The new password is too common. Choose
another."

4. Email link hand-off pages (/reset-password and /validate-email), not signed in
Centered card: a round primary-soft icon with a map pin, the title ("Reset your password" or
"Confirm your email") and the text "Open this on the phone where you use the Kadao app." A big
primary button "Open in the Kadao app" (phone icon). Small faint note: "The link stops working
after a while; if it has expired, ask for a new one in the app."
Error state: "This link is incomplete. Open the latest email from Kadao again." in danger
colour, with no button.

5. TODA dispatcher board (/dispatcher). Real-time; it updates by itself and needs no refresh.
Header: "TODA dispatcher · Poblacion TODA Terminal", then "Live queue. Offers last 30 s; 3 free
skips per driver per day. Terminal code: BLN-T1". A dismissible error banner above the sections
(e.g. "Too late — the offer moved on.").

Sections are cards, each with a title and a count chip:
a) Unassigned bookings. Rows like: "Marc: Poblacion TODA Terminal → Patar Beach · ₱50 cash
   (ride)". Scheduled rows add "· Scheduled for 30 Nov 2026, 9:00 AM" in muted text.
   Empty state: "No open bookings."
b) Ride line. A numbered list (#1, #2… in large bold primary). Each row: driver name (bold);
   under it, plate · "2 free skips" · a smartphone icon, or "· no smartphone" in warning colour.
   Right side, either:
   - no offer: "Waiting for a booking" and a quiet "Check out" text button (hover: danger); or
   - an open offer: a countdown pill "24s" (primary-soft; danger-soft and red at 10 s or less;
     "Syncing timer…" before it is known), "Poblacion TODA Terminal → Bolinao Falls · ₱80",
     for drivers without a smartphone a warning label with a phone icon "Call the driver", and
     two buttons, "Declined" (outline) and "Accept for driver" (primary). Both are disabled at 0 s.
   Empty state: "No drivers in the ride line."
c) Tour line. Same layout for tour offers, for example "Sunset & Sand Coastal Trail · ₱800".
d) On a trip. Each driver with their trip (tourist first name, route, trip code length,
   status). For assisted drivers (no smartphone), inline controls:
   - accepted: a "Trip code" input (uppercase, e.g. BLN-7K2Q) and "Start trip";
   - in progress: a checkbox "Driver received ₱150 in cash" (fare plus confirmed overtime) and
     "Complete trip".
   A driver suspended mid-trip shows a danger pill "suspended · finish this trip here".
e) Off duty. Drivers not checked in, each with a "Check in" button.
Also show a loading state ("Loading the queue…") and a phone layout where each row stacks.

6. Admin console (/admin). Tabs: Settings · Fare tables · Drivers · Resorts · Reports · Demo data.
Header: "Admin", "Settings and fares are versioned: a change is a new version, and every booking
keeps the version it was quoted with." Each tab has its own error alert and pending states.

6a. Settings
Card "New settings version" with a success pill "v1 in force today" at the top right. A form in
two columns, each field with a hint line:
Booking fee (₱) "Paid online by the tourist for each ride." · Driver share of the fee (₱) "Paid
out to the driver; at most the booking fee." · Tour service fee (₱) · Advance deposit (%) ·
Accept window (seconds) "10–120. TODA agreement." · Free skips per day "0–10." · Tour cutoff
"Local time, HH:mm." (17:00) · Overtime per started hour (₱) "Charged only if the tourist
confirms." · Effective from (date, "Today or later.") · Approval reference "Ordinance or
resolution number." Button "Save as new version", disabled until the approval reference is filled.
Card "Versions" with a count and a table: Version (v1 + "in force" pill) · From (2026-01-01) ·
Approval (DEMO-EXAMPLE) · Fee / driver (₱10 / ₱5) · Window / skips (30s / 3) · Cutoff /
overtime (17:00 / ₱100).

6b. Fare tables
A list of fare table versions. Each card shows the version, effective date, the approval
reference or a "Draft" warning pill, and an "In force" success pill on the current one.
Destinations and fares (₱): Patar Beach 50, Cape Bolinao Lighthouse 60, Bolinao Falls 80,
Enchanted Cave 50, St. James the Great Parish 30, Bolinao Town Proper 30.
A draft is editable: a peso input per destination (labelled "Fare to Patar Beach in pesos"),
Effective from, "Save draft" (outline), "LGU approval reference" input, and "Save and mark
approved" (primary). If any fare is empty, show "Enter a fare for every destination." in danger
text and disable both buttons. Approved versions are read-only. Button "New draft from the
table in force". Example error: "Every destination in the table in force needs a fare.
Missing: Bolinao Falls."

6c. Drivers
Card "Drivers (16)", table: Driver (name + username) · TODA no. / plate (TODA-101 · BLN 1001) ·
Status pill (pending warning, approved success, suspended danger, rejected neutral) · Rating
("4.8 ★ · 120 trips", or "—") · Actions.
Pending: "Approve" (soft) and "Reject" (outline). Approved: "Suspend". Suspended: "Reinstate".
Example error: "Only an applicant can be rejected. Suspend an active driver instead."

6d. Resorts
Card "Resorts (4)": Patar Seaside Cottages (Verified, permit expires 2027-12-31), Lighthouse
View Inn (Verified), Falls Garden Rooms (Permit pending), Cove Homestay (Unverified). Each row:
name + tier pill, a permit expiry date input, and the buttons "Permit on file" (soft),
"Permit in process" (outline) and "Remove permit" (outline).

6e. Reports
Card "Reports" with a count of open reports. Report cards, newest first. Each card:
category pill (serious categories such as "Unsafe driving" or "Harassment or threats" in danger;
others such as "Asked for more than the fare" in warning), status pill (open primary,
resolved neutral), date, driver name + plate + current driver status, trip code BLN-7K2Q,
reporter first name, the report text, and photo thumbnails if any.
If the driver was auto-suspended: "Reinstate driver" (soft) and "Keep suspended" (outline).
Then "Mark resolved" (primary).
Empty state: "No reports."

6f. Demo data
Card "Reset demo data": explanation ("Wipes bookings, offers and reports and restores the demo
seed. Demo logins keep working."), a danger button "Reset demo data" with a confirm step, a
success message "Reset done in 0.4 s", and a disabled state "Reset is only allowed on the
demo deployment."

7. LGU viewer (/lgu). Strictly read-only: no forms, no action buttons anywhere.
Header: "LGU view · Bolinao", "Read-only. Approved fares, resort permits, incidents and pilot
metrics. Tourist names and contacts are never shown."
Row of 4 metric tiles (uppercase label, big value, muted hint):
"Offers accepted in window 86%" (hint "142 offers answered"); "Trips completed 91%" (of 118
finished bookings); "Average rating 4.7 ★" (64 ratings); "Open reports 2" (1 serious · 3 SOS
in 30 days).
Card "Bookings per day (last 7 days)": grouped bars per day, rides (primary) vs tours (accent),
with a legend, day labels and accessible text.
Card "Fare table in force": version, approval reference, effective date, and a table of
destination → fare.
Card "Settings in force": booking fee ₱10, driver share ₱5, tour service fee ₱100.
Card "Resorts by permit status": three groups (Verified / Permit pending / Unverified) with
name, rating and permit expiry.
Card "Incident log" with a count, table: Date · Category · Driver plate · Status.

8. Resort dashboard (/resort), signed in as the owner of "Patar Seaside Cottages"
Header: the resort name, then "Guests request bookings in the Kadao app. Payment for the stay
is between you and the guest."
Card "Listing": tier pill, rating "4.6 ★", description, permit status and expiry.
Card "Rooms" with a count: Standard room (2 guests, ₱1,500/night), Family room (5 guests,
₱2,800/night).
Card "New requests and inquiries" with a count:
- booking request: guest first name, room, check-in → check-out, nights, "Confirm" (primary)
  and "Decline" (outline);
- inquiry: guest first name and message ("Do you have a room for 2 this weekend?"), a "Reply
  to the guest" input (max 1,000 characters) and "Send reply". Once replied, it leaves this list.
Card "Confirmed stays" with a count: each stay shows guest, room and dates; then either
"Request TODA pick-up" (soft button, only on the check-in day), or the muted text "Pick-up can
be requested on the check-in day (2026-12-05).", or a pick-up status pill once requested
("Pick-up: finding a driver" / "driver on the way" / "done").
Card "Declined" with a count.
Empty states for each list. Example error: "A pick-up can only be requested on the guest's
check-in day."

9. Accountant (/accountant). Design the planned version.
Header "Accountant", "Cash refund requests and payment references, nothing else."
A queue table of refund requests: date, trip code, tourist first name, amount (₱), reason,
status (requested / approved / rejected / sent). Actions: "Approve", "Reject", and for approved
ones "Mark as sent" with a payment-reference input (e.g. GCash ref 1234 5678 9012). Filters by
status, server-side pagination ("1–20 of 57"), and an empty state.

10. Shared states
- No access: "This account cannot open this console." with a link back to Home.
- 404 page in the same style.
- A loading skeleton for a console page.
- Toast/alert styles for success, warning and error.

═══ DELIVERABLES ═══
- One screen per page above, desktop and phone, plus the key states (empty, loading, error,
  pending/disabled, success).
- A small component sheet: sidebar, page header, section card with count chip, status pill
  tones, buttons (primary / outline / soft / danger, with disabled and loading states), text
  input, number/peso input, date input, checkbox, tabs, data table, metric tile, countdown pill
  and alert.
- Use semantic HTML and Tailwind-style utility classes mapped to the tokens above, so the
  design can be ported to a Next.js 16 + Tailwind v4 app. No external images except Lucide
  icons. Never put real personal data in samples.
```
