import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";

describe("ops watch (R-04)", () => {
  afterEach(() => vi.useRealTimers());

  it("alerts the admins once about a ride without a driver and an unanswered SOS", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Hotel lobby", pickupAt: null });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    await tourist.mutation(api.safety.logSos, { bookingId: null, lat: null, lng: null });
    const titles = async () => await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).map((n) => n.title));

    // Fresh: nothing to tell yet.
    expect(await t.mutation(internal.opsWatch.check, {})).toBe(0);

    // 20 minutes later: still no driver (nobody is online) and nobody acknowledged the SOS.
    vi.setSystemTime(Date.now() + 20 * 60_000);
    expect((await t.run((ctx) => ctx.db.get("bookings", bookingId)))!.status).toBe("offering");
    expect(await t.mutation(internal.opsWatch.check, {})).toBe(2);
    expect(await titles()).toEqual(expect.arrayContaining(["No driver yet", "SOS not acknowledged"]));
    // Each alert goes out once.
    expect(await t.mutation(internal.opsWatch.check, {})).toBe(0);
  });
});
