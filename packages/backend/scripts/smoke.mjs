// Usage: npm run smoke -w @kadao/backend   (needs `convex dev` running, then seed:run + seed:demoAccounts)
// End-to-end smoke test against the running local Convex deployment (like the app would call it).
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";
const api = anyApi;
const url = process.env.CONVEX_URL ?? "http://127.0.0.1:3210";
const ok = (cond, msg) => { console.log((cond ? "PASS " : "FAIL ") + msg); if (!cond) process.exitCode = 1; };

async function signIn(username, password = "Bolinao-Demo-2026") {
  const c = new ConvexHttpClient(url);
  const r = await c.mutation(api.auth.signInWithUsernamePassword, { username, password });
  if (r.status !== "complete") return { c: null, r };
  c.setAuth(r.tokens.accessToken);
  await c.mutation(api.me.ensureProfile, {});
  return { c, r };
}

const touristSignIn = await signIn("tourist");
if (touristSignIn.r.userError?.error === "RATE_LIMITED") {
  console.error(`Sign-in is rate-limited after the last run. Wait ${Math.ceil(touristSignIn.r.userError.retryAfterMs / 1000)} s and run again.`);
  process.exit(1);
}
const tourist = touristSignIn.c;
ok(tourist, "demo tourist signs in with demo password");
const me = await tourist.query(api.me.profile, {});
ok(me?.activeRole === "tourist" && me?.name === "Marc", `profile is tourist Marc (${me?.name})`);

const bad = await signIn("tourist", "wrong-password-123");
ok(bad.r.status === "error" && bad.r.userError.error === "INVALID_CREDENTIALS", "wrong password rejected");

const stranger = new ConvexHttpClient(url);
const steal = await stranger.mutation(api.auth.signUpWithUsernamePassword, { username: "admin", password: "attacker-pass-123" });
ok(steal.status === "error" && steal.userError.error === "USERNAME_TAKEN", "cannot sign up as seeded 'admin'");

const spots = await tourist.query(api.catalog.spots, { tenantSlug: "bolinao", featuredOnly: true });
ok(spots.length === 3, `3 featured spots (${spots.map((s) => s.name).join(", ")})`);

const id = await tourist.mutation(api.bookings.createRide, { destinationSlug: "patar", pickup: "Poblacion TODA Terminal", pickupAt: null });
let b = await tourist.query(api.bookings.get, { bookingId: id });
ok(b.status === "pending_payment" && b.quote.total === 6000, `booking created, total ₱${b.quote.total / 100}, code ${b.tripCode}`);

const failed = await tourist.mutation(api.bookings.payBookingFee, { bookingId: id, method: "gcash", simulateFailure: true });
ok(failed.status === "failed", "simulated payment failure");
const paid = await tourist.mutation(api.bookings.payBookingFee, { bookingId: id, method: "gcash" });
ok(paid.status === "paid" && paid.charged === 1000, `paid ₱${paid.charged / 100} fee, ref ${paid.reference}`);
b = await tourist.query(api.bookings.get, { bookingId: id });
ok(b.status === "offering", "booking is now offering to drivers");

const driver = (await signIn("driver01")).c;
const dme = await driver.query(api.me.profile, {});
ok(dme?.activeRole === "driver", `driver01 signs in as driver (${dme?.name})`);
let leaked = false;
try { await driver.query(api.bookings.get, { bookingId: id }); leaked = true; } catch {}
ok(!leaked, "driver cannot read the tourist's booking via bookings.get");

const c1 = await tourist.mutation(api.bookings.cancel, { bookingId: id });
ok(c1.credited === 1000, "cancel credits ₱10");
ok((await tourist.query(api.bookings.creditBalance, {})) === 1000, "credit balance ₱10");
const n = await tourist.query(api.notifications.mine, {});
ok(n.some((x) => x.bookingId === id), `notifications include the booking (${n.length} total)`);

const anon = new ConvexHttpClient(url);
ok((await anon.query(api.bookings.mine, {})).length === 0, "signed-out bookings.mine is empty, no throw");

// ── Week 2: rotation dispatch, driver trip, dispatcher assisted mode ──
const todayManila = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const d1 = (await signIn("driver01")).c;
const d2 = (await signIn("driver02")).c;
const dispatcher = (await signIn("dispatcher")).c;
for (const c of [d1, d2]) { try { await c.mutation(api.dispatch.checkOut, {}); } catch {} }
await d1.mutation(api.dispatch.checkInWithCode, { terminalCode: "BLN-T1" });
await d2.mutation(api.dispatch.checkInWithCode, { terminalCode: "BLN-T1" });
let h1 = await d1.query(api.dispatch.driverHome, { onDate: todayManila });
ok(h1.checkedIn && h1.position.ride !== null, `driver01 checked in (#${h1.position.ride} in ride line)`);

const ride = await tourist.mutation(api.bookings.createRide, { destinationSlug: "falls", pickup: "Poblacion TODA Terminal", pickupAt: null });
await tourist.mutation(api.bookings.payBookingFee, { bookingId: ride, method: "maya" });
const offeredTo = async () => {
  for (const [name, c] of [["driver01", d1], ["driver02", d2]]) {
    const h = await c.query(api.dispatch.driverHome, { onDate: todayManila });
    if (h.offer?.bookingId === ride) return { name, c, h };
  }
  return null;
};
let first = await offeredTo();
ok(first !== null, `paid ride offered to the first driver in line (${first?.name}, ${Math.round((first.h.offer.expiresAt - first.h.offer.createdAt) / 1000)} s window)`);
await first.c.mutation(api.dispatch.respond, { offerId: first.h.offer.offerId, accept: false });
const second = await offeredTo();
ok(second !== null && second.name !== first.name, `decline passes it to the next driver (${second?.name})`);
await second.c.mutation(api.dispatch.respond, { offerId: second.h.offer.offerId, accept: true });
let tb = await tourist.query(api.bookings.get, { bookingId: ride });
ok(tb.status === "accepted" && tb.driver !== null, `tourist sees driver assigned: ${tb.driver?.name} (${tb.driver?.plate})`);

const wrong = await second.c.mutation(api.dispatch.startTrip, { bookingId: ride, tripCode: "BLN-ZZZZ", clientEventId: `${ride}:bad` });
ok(wrong?.wrongTripCode?.attemptsLeft === 4, "wrong trip code rejected (and counted)");
await second.c.mutation(api.dispatch.startTrip, { bookingId: ride, tripCode: tb.tripCode, clientEventId: `${ride}:start` });
await second.c.mutation(api.dispatch.endTrip, { bookingId: ride, clientEventId: `${ride}:end` });
tb = await tourist.query(api.bookings.get, { bookingId: ride });
const earn = (await second.c.query(api.dispatch.driverHome, { onDate: todayManila })).today;
ok(tb.status === "completed" && earn.feeShare >= 500, `trip completed; driver today: ${earn.trips} trip(s), ₱${earn.cashFares / 100} cash, ₱${earn.feeShare / 100} fee share`);

const board = await dispatcher.query(api.dispatch.board, { onDate: todayManila });
ok(Array.isArray(board.rideLine) && board.offDuty.length > 0, `dispatcher board: ${board.rideLine.length} in ride line, ${board.offDuty.length} off duty`);
const noPhone = board.offDuty.find((d) => !d.hasSmartphone);
await dispatcher.mutation(api.dispatch.dispatcherCheckIn, { driverId: noPhone.driverId });
for (const c of [d1, d2]) { try { await c.mutation(api.dispatch.checkOut, {}); } catch {} }
const ride2 = await tourist.mutation(api.bookings.createRide, { destinationSlug: "patar", pickup: "Poblacion TODA Terminal", pickupAt: null });
await tourist.mutation(api.bookings.payBookingFee, { bookingId: ride2, method: "gcash" });
const row = (await dispatcher.query(api.dispatch.board, { onDate: todayManila })).rideLine.find((r) => r.offer?.bookingId === ride2);
ok(row && row.name === noPhone.name, `ride offered to ${noPhone.name} (no smartphone)`);
await dispatcher.mutation(api.dispatch.acceptForDriver, { offerId: row.offer.offerId });
ok((await tourist.query(api.bookings.get, { bookingId: ride2 })).status === "accepted", "dispatcher accepted on the driver's behalf");
let forbidden = false;
try { await tourist.query(api.dispatch.board, { onDate: todayManila }); } catch { forbidden = true; }
ok(forbidden, "tourist cannot open the dispatcher board");

// ───────────── Week 3: tours, resorts, safety, admin, LGU ─────────────
const tours = await tourist.query(api.catalog.tours, { tenantSlug: "bolinao", onDate: todayManila });
ok(tours.length === 3 && tours[0].stopNames.length > 0, `3 tour packages with stops (${tours[0].name}: ${tours[0].stopNames.join(" → ")})`);
const sunset = tours.find((t) => t.name.startsWith("Sunset"));
try { await d1.mutation(api.dispatch.checkInWithCode, { terminalCode: "BLN-T1" }); } catch {}
const tourBooking = await tourist.mutation(api.tours.book, { tourId: sunset._id, pickup: "Poblacion TODA Terminal", pickupAt: null });
await tourist.mutation(api.bookings.payBookingFee, { bookingId: tourBooking, method: "maya" });
const tourOffer = (await d1.query(api.dispatch.driverHome, { onDate: todayManila })).offer;
ok(tourOffer?.bookingId === tourBooking && tourOffer.rotation === "tour", "tour offered through the tour rotation");
await d1.mutation(api.dispatch.respond, { offerId: tourOffer.offerId, accept: true });
const tourCode = (await tourist.query(api.bookings.get, { bookingId: tourBooking })).tripCode;
await d1.mutation(api.dispatch.startTrip, { bookingId: tourBooking, tripCode: tourCode, clientEventId: `${tourBooking}:start` });
await d1.mutation(api.tours.proposeOvertime, { bookingId: tourBooking, minutesPastCutoff: 61, extraStop: null });
const ot = (await tourist.query(api.bookings.get, { bookingId: tourBooking })).overtime;
ok(ot?.amount === 25000 && ot.status === "proposed", `61 min past cutoff proposed: ₱${ot?.amount / 100} (TC-D-07-01)`);
await tourist.mutation(api.tours.respondOvertime, { bookingId: tourBooking, proposedAt: ot.proposedAt, accept: true });
const cashBefore = (await d1.query(api.dispatch.driverHome, { onDate: todayManila })).today.cashFares;
await d1.mutation(api.dispatch.endTrip, { bookingId: tourBooking, clientEventId: `${tourBooking}:end` });
const cashAfter = (await d1.query(api.dispatch.driverHome, { onDate: todayManila })).today.cashFares;
ok(cashAfter - cashBefore === sunset.price + 25000, `driver cash includes package + confirmed overtime (+₱${(cashAfter - cashBefore) / 100})`);

const resortOwner = (await signIn("resort")).c;
const resortsList = await tourist.query(api.catalog.resorts, { tenantSlug: "bolinao", onDate: todayManila });
ok(resortsList.map((r) => r.tier).join(",") === "verified,verified,pending,unverified", "resorts ranked verified → pending → unverified");
const patar = resortsList[0];
const patarRoom = (await tourist.query(api.resorts.get, { resortId: patar._id, onDate: todayManila })).rooms[0];
const tomorrow = new Date(Date.now() + 8 * 3600 * 1000 + 86400000).toISOString().slice(0, 10);
const after = new Date(Date.now() + 8 * 3600 * 1000 + 2 * 86400000).toISOString().slice(0, 10);
const stay = await tourist.mutation(api.resorts.request, { resortId: patar._id, roomId: patarRoom._id, checkIn: todayManila, checkOut: tomorrow });
await resortOwner.mutation(api.resorts.respond, { resortBookingId: stay, confirm: true });
const pickup = await resortOwner.mutation(api.resorts.requestPickup, { resortBookingId: stay });
ok((await tourist.query(api.bookings.get, { bookingId: pickup })).status === "offering", "resort pick-up for a confirmed stay enters the ride rotation (TC-D-08-02)");
let inquiryOnly = false;
const cove = resortsList.at(-1);
try { await tourist.mutation(api.resorts.request, { resortId: cove._id, roomId: patarRoom._id, checkIn: tomorrow, checkOut: after }); } catch { inquiryOnly = true; }
ok(inquiryOnly, "unverified resort takes inquiries only (TC-D-08-01)");

const rep = await tourist.mutation(api.safety.createReport, { bookingId: ride, category: "rude", text: "Smoke test report", photoId: null });
ok(rep.suspended === false, "minor report recorded without suspending the driver");
await tourist.mutation(api.safety.logSos, { bookingId: null, lat: null, lng: null });

const lgu = (await signIn("lgu")).c;
const dash = await lgu.query(api.lgu.dashboard, { onDate: todayManila });
ok(dash.fareTable?.approvalRef && dash.metrics.offersAnswered > 0 && dash.incidents.sosLast30Days >= 1, `LGU dashboard: ${dash.metrics.acceptedInWindowPct}% accepted in window, ${dash.metrics.completionPct}% completed, ${dash.incidents.openReports} open report(s)`);
ok(!JSON.stringify(dash).includes("Marc"), "LGU dashboard shows no tourist names");

const admin = (await signIn("admin")).c;
const adminSettings = await admin.query(api.admin.settings, { onDate: todayManila });
const adminFares = await admin.query(api.admin.fareTables, { onDate: todayManila });
ok(adminSettings.inForceVersion === 1 && adminFares.inForceVersion === 1, "admin sees settings v1 and fare table v1 in force");
ok((await admin.query(api.admin.reports, {})).length >= 1, "admin sees the report");
ok((await admin.query(api.admin.demoStatus, {})).resetAllowed === true, "demo reset allowed on the local deployment");
