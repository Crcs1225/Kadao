import { expect, test } from "@playwright/test";
import type { Id } from "@kadao/backend/dataModel";

import { anonymous, api, errorCode, retryKey, signIn, waitFor, type Client } from "../lib/convex";
import { manilaDate, STAFF_PASSWORD, TENANT } from "../lib/env";

/** Pilot features and the security review of 2026-12-10, on the real staging backend. */

const DAY = 86_400_000;
const page = { paginationOpts: { numItems: 5, cursor: null } };
const monday = () => { const at = Date.parse(`${manilaDate()}T00:00:00Z`); return new Date(at - ((new Date(at).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10); };

test.describe("staff data stays with staff", () => {
  const calls: [string, (c: Pick<Client, "query">) => Promise<unknown>][] = [
    ["weekly report", (c) => c.query(api.weeklyReport.weekly, { weekStart: monday() })],
    ["driver payday list", (c) => c.query(api.driverSettlements.payday, { onDate: manilaDate() })],
    ["driver records", (c) => c.query(api.adminDrivers.driverPage, page)],
    ["reports", (c) => c.query(api.adminReports.reportPage, page)],
    ["active SOS", (c) => c.query(api.adminReports.activeSos, {})],
    ["QR payments", (c) => c.query(api.manualPayments.page, { ...page, status: "submitted" })],
    ["refunds to send back", (c) => c.query(api.refundTransfers.page, { ...page, status: "waiting" })],
    ["business payouts", (c) => c.query(api.payouts.overview, {})],
    ["data console", (c) => c.query(api.data.browse, { table: "drivers", page: 0, pageSize: 5 })],
    ["platform health", (c) => c.query(api.admin.platformHealth, { onDate: manilaDate() })],
    ["sales", (c) => c.query(api.sales.transactions, page as never)],
  ];
  for (const who of ["visitor", "tourist", "driver01", "guide01", "resort", "restaurant", "dispatcher"]) {
    test(`${who} is refused every staff list`, async () => {
      const client = who === "visitor" ? anonymous() : await signIn(who);
      for (const [name, call] of calls) {
        const result = await call(client as Client).then(() => "OPENED", (e) => errorCode(e) ?? "refused");
        expect(result, `${who}: ${name}`).toBe(who === "visitor" ? "not_signed_in" : "forbidden");
      }
    });
  }
});

test.describe("a ride booked ahead", () => {
  let bookingId: Id<"bookings"> | undefined;
  test.afterAll(async () => {
    if (bookingId) await (await signIn("tourist")).mutation(api.bookings.cancel, { bookingId, refundTo: "method" }).catch(() => undefined);
  });

  test("is offered to the driver the tourist asked for, with its pickup time, and cancels free", async () => {
    const [tourist, driver] = [await signIn("tourist"), await signIn("driver01")];
    const asked = (await tourist.query(api.bookings.pastDrivers, { vehicle: "tricycle" })).find((d) => d.name.startsWith("Ricardo"));
    test.skip(!asked, "The demo tourist has not ridden with driver01 on staging yet");
    const to = (await tourist.query(api.rideRates.priceList, { tenantSlug: TENANT }))!.prices[0]!.id;
    const ride = { vehicle: "tricycle" as const, tripType: "one_way" as const, from: "terminal", to };
    const q = await tourist.query(api.rideRates.quote, { tenantSlug: TENANT, ...ride });
    if (!q || "unavailable" in q) throw new Error("No price on staging");
    // Two days ahead at a random minute, so reruns do not clash in the driver's calendar.
    const pickupAt = Date.now() + 2 * DAY + Math.floor(Math.random() * 6 * 60) * 60_000;
    bookingId = await tourist.mutation(api.bookings.createCharter, { ...ride, pickupAt, requestDriverId: asked!.driverId, expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total }, idempotencyKey: retryKey("e2e-ahead") });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash", idempotencyKey: retryKey("e2e-ahead-pay") });
    const offer = await waitFor(async () => { const { offer } = await driver.query(api.dispatch.driverHome, { onDate: manilaDate() }); return offer?.bookingId === bookingId ? offer : null; }, "the booked ride to reach driver01", 30_000);
    expect(offer).toMatchObject({ advance: true, prepaid: true, charter: { tripType: "one_way", pickupAt } });
    await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
    const booking = await tourist.query(api.bookings.get, { bookingId });
    expect(booking).toMatchObject({ status: "accepted", quote: { prepaid: true }, charterCancel: { free: true }, canReport: true });
    expect(await tourist.mutation(api.bookings.cancel, { bookingId, refundTo: "method" })).toMatchObject({ toMethod: q.total });
    bookingId = undefined;
  });
});

test.describe("admin tools", () => {
  test.beforeEach(() => test.skip(!STAFF_PASSWORD, "Set KADAO_E2E_STAFF_PASSWORD to sign in as staff."));

  test("a lost-item report reaches the admin, whose reply reaches the tourist", async () => {
    const [tourist, admin] = [await signIn("tourist"), await signIn("admin")];
    let bookingId: Id<"bookings"> | undefined;
    for (const b of (await tourist.query(api.bookings.mine, {})).filter((x) => x.status === "completed")) {
      // One report of each kind per trip, so earlier runs may have used up this trip.
      const { canReport, myReports } = await tourist.query(api.bookings.get, { bookingId: b._id });
      if (canReport && !myReports.some((r) => r.category === "lost_item")) { bookingId = b._id; break; }
    }
    test.skip(!bookingId, "No completed trip without a lost-item report on staging");
    const text = `Staging test ${retryKey("umbrella")}`;
    await tourist.action(api.safety.submitReport, { bookingId: bookingId!, category: "lost_item", text });
    const row = (await admin.query(api.adminReports.reports, {})).find((r) => r.text === text)!;
    expect(row).toMatchObject({ category: "lost_item", status: "open" });
    await admin.mutation(api.adminReports.resolveReport, { reportId: row._id, reply: "The driver has it.", confirmed: false });
    expect((await tourist.query(api.bookings.get, { bookingId: bookingId! })).myReport).toMatchObject({ status: "resolved", reply: "The driver has it." });
  });

  test("the weekly report adds up", async () => {
    const r = await (await signIn("admin")).query(api.weeklyReport.weekly, { weekStart: monday() });
    const completion = r.gate1.find((g) => g.id === "completion")!;
    const ended = r.rides.completed + r.rides.cancelled + r.rides.noShow;
    expect(completion.value).toBe(ended ? Math.round((r.rides.completed / ended) * 100) : null);
    expect(r.gate1).toHaveLength(6);
  });

  test("the data console hides payout accounts and licenses", async () => {
    const superAdmin = await signIn("superadmin");
    const rows = await superAdmin.query(api.data.browse, { table: "drivers", page: 0, pageSize: 50 });
    expect(rows.rows.length).toBeGreaterThan(0);
    for (const row of rows.rows) expect([row.payoutAccount ?? null, row.licenseNo ?? null]).toEqual([null, null]);
  });

  test("every platform health check can run", async () => {
    const { checks } = await (await signIn("superadmin")).query(api.admin.platformHealth, { onDate: manilaDate() });
    expect(checks.filter((c) => c.status === "failed")).toEqual([]);
    expect(checks.map((c) => c.id)).toEqual(expect.arrayContaining(["rates", "privateFiles"]));
  });
});
