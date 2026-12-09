# Kadao demo script (10 minutes)

For presenting Kadao to TODA officers, the LGU and partners. Written so someone who did not build it can run it.

**Setup (before the audience arrives, 5 minutes)**

| Device | Who | Sign in as | Screen |
| --- | --- | --- | --- |
| Phone A | Tourist | `tourist` (demo button "Tourist (Marc)") | Home |
| Phone B | Driver | `driver01` (Ricardo Del Mar) | Driver dashboard |
| Laptop tab 1 | TODA dispatcher | `dispatcher` | `/dispatcher` |
| Laptop tab 2 | Admin | `admin` | `/admin` |
| Laptop tab 3 | LGU | `lgu` | `/lgu` |
| Laptop tab 4 (optional) | Resort owner | `resort` | `/resort` |
| Laptop tab 6 (optional) | Restaurant owner | `restaurant` | `/restaurant` |
| Laptop tab 5 (optional) | Super admin | `superadmin` | `/admin/data` |

Password for every demo account: `Bolinao-Demo-2026`. Use separate browsers or private windows for the laptop tabs (each tab needs its own sign-in).

1. Super admin → **Demo data → Reset demo data**.
2. Phone B: type terminal code **`BLN-T1`** → **Check in**. The dispatcher tab shows Ricardo in the ride and tour lines.
3. Dispatcher tab: under *Off duty*, press **Check in** next to **Ben Aquino** (no smartphone).

Sign in once per device and stay signed in (the sign-in limit is 5 quick attempts per account).

---

## 1. The problem and the promise (1 min)

Say: tourists cannot book a tricycle ahead or know the fair price; TODA drivers lose trips to outsiders. Kadao keeps the TODA line fair (rotation, not "nearest phone"), uses official fares, and gives the LGU visibility.

## 2. Tourist books a ride (2 min) — Phone A

1. Home → **Book a Ride** → destination **Patar Beach**.
2. Point out the split: **TODA fare in cash to the driver**, only the **₱10 booking fee online**.
3. **Book Now** → choose **GCash** → **Pay ₱10 booking fee** (demo payment) → *Finding your driver*.

## 3. Rotation and the 30-second offer (2 min) — Phone B + dispatcher tab

1. Phone B rings: full-screen offer with a **30 s countdown**, destination, cash fare and fee share.
2. Dispatcher tab shows the same offer and countdown live.
3. Press **Decline** → the offer moves to **Ben Aquino** (next in line). Say: a decline uses one of 3 free skips; the driver keeps his place.
4. Dispatcher: Ben has no smartphone, so press **Accept for driver** (the TODA calls him).

Optional: on Phone A, *Booking Confirmed* shows Ben, his plate and the **trip code**.

## 4. Trip by code, cash confirmed (1 min) — dispatcher tab

1. Under *On a trip*, type the tourist's trip code (from Phone A) → **Start trip**.
2. Tick **Driver received ₱… in cash** → **Complete trip**.
3. Phone A: **Rate** the trip (stars). Mention **Report a problem** and **SOS · share my location** on the trip screen.

## 5. Tours with overtime (1.5 min) — Phone A + Phone B

1. Phone A: Home → **Tour packages** → **Sunset & Sand Coastal Trail** → show stops, cutoff 5 PM and the overtime rule → **Book · ₱100 service fee** → **Pay ₱100 service fee**.
2. Phone B gets the tour offer from the **tour line** → **Accept** → enter the trip code → **Start trip**.
3. Phone B: **Add time / one more stop** → **60 min** → **Ask the tourist**.
4. Phone A: *Your driver asks for extra time* → **Confirm**. Say: nothing is charged unless the tourist confirms.
5. Phone B: **End trip** (the cash shown now includes the overtime).

## 6. Resorts (1 min) — Phone A + resort tab

1. Phone A: Home → **Browse Resorts**. Point out **Verified / Permit pending / Unverified** and that only verified resorts take online requests.
2. **Patar Seaside Cottages** → choose a room → **Request booking**.
3. Resort tab: **Confirm** → **Request TODA pick-up**. The pick-up goes into the same ride rotation.

## 7. Admin and LGU (1.5 min) — laptop

1. Admin → **Settings**: change the booking fee to ₱15 with an approval reference → **Save as new version**. Say: old bookings keep ₱10; versions are never edited.
2. Super Admin → **Ride Rates** (`/admin/rates`): publish a new rate card version. New bookings use it at once; booked rides keep their price.
3. Admin → **Driver Queue** (`/admin/drivers`): approve the new applicant **Paolo Lim**. Open **Resorts** (`/admin/resorts`) and set a permit to update its tier.
4. LGU tab: ride rates in force, Kadao fees, resorts by permit status, incident log, bookings per day, and the pilot metrics (offers accepted in window, completion, average rating). Say: read-only, no tourist names.

## Close

Ask TODA for: joining, the fare table, the booking fee and split, free skips per day. Ask the LGU for: the approval route for fares and fees, permit data for resorts.

**After the demo:** Super admin → **Reset demo data**.

## If something goes wrong

| Symptom | Fix |
| --- | --- |
| "Too many attempts" at sign-in | Wait one minute; do not retry repeatedly |
| Phone B gets no offer | Check it is checked in (dispatcher tab shows it in the line) and not holding another offer |
| Dispatcher tab says "Syncing timer…" | Wait a second; it samples the server clock |
| A screen looks stale | Pull back to Home, or reload the browser tab |
| Demo data messy | Admin → Demo data → Reset (keeps all demo logins) |


## Optional GPS walkthrough

On a local or hosted demo deployment, run `npx convex run seed:touristDashboardExamples '{}'` from the backend workspace after creating the demo accounts. This adds an accepted terminal-to-Patar ride with pickup and destination pins when the demo tourist has no open trip. If that sample ride is already active, the seed fills missing pins.

Open the ride as `tourist` and check the assigned driver's name. Use that driver's demo account on the other device. In a fresh seed the first available driver is usually Ricardo (`driver01`). Choose **Share my location** on web or **Share my GPS** on mobile and grant device permission. The other device displays the position once it receives a fresh fix. Either side can stop sharing from the same map.
