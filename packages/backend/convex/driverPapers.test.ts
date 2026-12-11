import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";

const DAY = 86_400_000;
const day = (n: number) => localDate(Date.now() + n * DAY);
const today = () => day(0);

describe("driver papers (R-07)", () => {
  it("an admin records the expiry dates; expired papers stop going online and offers", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const driver = await signInAs(t, "driver01");
    const driverId = (await t.run(async (ctx) => (await ctx.db.query("drivers").collect())[0]!._id));
    await expect(driver.mutation(api.adminDrivers.setDriverPapers, { driverId, licenseExpiresOn: day(100), registrationExpiresOn: day(100) })).rejects.toThrow(/forbidden/);
    await expect(admin.mutation(api.adminDrivers.setDriverPapers, { driverId, licenseExpiresOn: "2027-02-30", registrationExpiresOn: day(100) })).rejects.toThrow(/invalid_date/);

    // Missing papers (older drivers) only warn.
    expect((await driver.query(api.dispatch.driverHome, { onDate: today() })).papers).toMatchObject({ state: "missing" });
    await driver.mutation(api.dispatch.goOnline, {});
    expect((await driver.query(api.dispatch.driverHome, { onDate: today() })).checkedIn).toBe(true);

    // Expired papers take the driver offline at once and keep them off.
    await admin.mutation(api.adminDrivers.setDriverPapers, { driverId, licenseExpiresOn: day(-1), registrationExpiresOn: day(200) });
    const home = await driver.query(api.dispatch.driverHome, { onDate: today() });
    expect(home).toMatchObject({ checkedIn: false, papers: { state: "expired", first: { paper: "license" } } });
    await expect(driver.mutation(api.dispatch.goOnline, {})).rejects.toThrow(/papers_expired/);

    await admin.mutation(api.adminDrivers.setDriverPapers, { driverId, licenseExpiresOn: day(400), registrationExpiresOn: day(200) });
    await driver.mutation(api.dispatch.goOnline, {});
    expect((await driver.query(api.dispatch.driverHome, { onDate: today() })).papers).toMatchObject({ state: "valid", licenseExpiresOn: day(400) });
    const rows = await admin.query(api.adminDrivers.driverPage, { paginationOpts: { numItems: 50, cursor: null } });
    expect(rows.page.find((r) => r._id === driverId)).toMatchObject({ papersState: "valid", papers: { registrationExpiresOn: day(200) } });
  });

  it("the daily job reminds once at 30, 7 and 1 days and takes expired drivers offline", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const driver = await signInAs(t, "driver01");
    const driverId = (await t.run(async (ctx) => (await ctx.db.query("drivers").collect())[0]!._id));
    const titles = async () => await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).map((n) => n.title));

    await admin.mutation(api.adminDrivers.setDriverPapers, { driverId, licenseExpiresOn: day(7), registrationExpiresOn: day(300) });
    expect(await t.mutation(internal.driverPapers.remind, {})).toBe(1);
    expect(await t.mutation(internal.driverPapers.remind, {})).toBe(0);
    expect((await titles()).filter((x) => x === "Renew your papers")).toHaveLength(1);
    expect(await titles()).toContain("Driver papers expiring");

    // A day with no reminder step sends nothing.
    await admin.mutation(api.adminDrivers.setDriverPapers, { driverId, licenseExpiresOn: day(12), registrationExpiresOn: day(300) });
    expect(await t.mutation(internal.driverPapers.remind, {})).toBe(0);

    // The papers lapsed (set directly: an admin would not record expired dates on purpose).
    await driver.mutation(api.dispatch.goOnline, {});
    await t.run(async (ctx) => {
      const d = (await ctx.db.get("drivers", driverId))!;
      await ctx.db.patch("drivers", driverId, { papers: { ...d.papers!, licenseExpiresOn: day(-1) } });
    });
    expect(await t.mutation(internal.driverPapers.remind, {})).toBe(1);
    expect(await titles()).toEqual(expect.arrayContaining(["Your papers expired", "Driver papers expired"]));
    expect((await driver.query(api.dispatch.driverHome, { onDate: today() })).checkedIn).toBe(false);
  });
});
