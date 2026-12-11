import { expect, test } from "@playwright/test";

import { anonymous, api, errorCode, signIn } from "../lib/convex";
import { manilaDate } from "../lib/env";

/** Who may see what: each role reaches its own screens' data and nobody else's. */
test.describe("access rules", () => {
  test("a visitor has no bookings and cannot open staff data", async () => {
    const visitor = anonymous();
    expect(await visitor.query(api.bookings.mine, {})).toEqual([]);
    expect(await visitor.query(api.dispatch.board, { onDate: manilaDate() }).then(() => "opened", (e) => errorCode(e) ?? "refused")).not.toBe("opened");
  });

  test("a tourist cannot open the dispatcher board or admin reports", async () => {
    const tourist = await signIn("tourist");
    expect(await tourist.query(api.dispatch.board, { onDate: manilaDate() }).then(() => "opened", errorCode)).toBe("forbidden");
    expect(await tourist.query(api.adminReports.reports, {}).then(() => "opened", errorCode)).toBe("forbidden");
  });

  test("a driver cannot read a tourist's booking", async () => {
    const [tourist, driver] = await Promise.all([signIn("tourist"), signIn("driver01")]);
    const [latest] = await tourist.query(api.bookings.mine, {});
    test.skip(!latest, "The demo tourist has no bookings on staging yet");
    expect(await driver.query(api.bookings.get, { bookingId: latest!._id }).then(() => "read", errorCode)).toBe("booking_not_found");
  });

  test("the dispatcher sees the driver lines", async () => {
    const board = await (await signIn("dispatcher")).query(api.dispatch.board, { onDate: manilaDate() });
    expect(Array.isArray(board.rideLine)).toBe(true);
    expect(board.offDuty.length + board.rideLine.length).toBeGreaterThan(0);
  });

  test("the LGU sees totals but no tourist names", async () => {
    const dashboard = await (await signIn("lgu")).query(api.lgu.dashboard, { onDate: manilaDate() });
    expect(dashboard.metrics).toBeTruthy();
    const tourist = await (await signIn("tourist")).query(api.me.profile, {});
    expect(JSON.stringify(dashboard)).not.toContain(tourist!.name);
  });

  test("the admin sees reports", async () => {
    expect(Array.isArray(await (await signIn("admin")).query(api.adminReports.reports, {}))).toBe(true);
  });
});
