import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { addNotification } from "./lib/notifications";
import { smsNumber, smsText, smsWorthy } from "./sms";

describe("SMS fallback (R-03)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("formats Philippine mobile numbers and keeps texts short", () => {
    expect(smsNumber("+63 917 123 4567")).toBe("09171234567");
    expect(smsNumber("0917-123-4567")).toBe("09171234567");
    expect(smsNumber("02 8123 4567")).toBeNull();
    expect(smsNumber(null)).toBeNull();
    expect(smsText("Driver assigned!", "Ricardo is on the way.")).toBe("Kadao: Driver assigned! Ricardo is on the way.");
    expect(smsText("x", "y".repeat(400)).length).toBe(300);
  });

  it("only ride and tour notices go by SMS, never chat messages", () => {
    expect(smsWorthy({ type: "booking", bookingId: "b1" })).toBe(true);
    expect(smsWorthy({ type: "booking", bookingId: "b1", chat: { kind: "ride", id: "b1" } })).toBe(false);
    expect(smsWorthy({ type: "booking", bookingId: null })).toBe(false);
    expect(smsWorthy({ type: "system", bookingId: "b1" })).toBe(false);
  });

  it("texts every admin about an SOS, also those with the app, but not for each repeated press", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const t = await seededBackend();
      const tourist = await signInAs(t, "tourist");
      vi.stubEnv("SEMAPHORE_API_KEY", "test-key");
      vi.stubEnv("DEMO_MODE", undefined);
      vi.stubEnv("CONVEX_CLOUD_URL", "https://kadao-test.convex.cloud");
      const staff = await t.run(async (ctx) => {
        const admins = (await ctx.db.query("profiles").collect()).filter((p) => ["admin", "super_admin"].includes(p.activeRole) && !p.suspended);
        for (const p of admins) await ctx.db.insert("pushTokens", { profileId: p._id, token: `ExponentPushToken[${p._id}]`, platform: "android", updatedAt: Date.now() });
        return admins.length;
      });
      expect(staff).toBeGreaterThan(0);
      const texts = async () => await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((f) => f.name.startsWith("sms")).length);
      const press = () => tourist.mutation(api.safety.logSos, { bookingId: null, lat: null, lng: null });
      await press();
      expect(await texts()).toBe(staff);
      vi.setSystemTime(Date.now() + 60_000);
      await press();
      expect(await texts()).toBe(staff);
      vi.setSystemTime(Date.now() + 6 * 60_000);
      await press();
      expect(await texts()).toBe(2 * staff);
    } finally {
      vi.useRealTimers();
    }
  });

  it("schedules an SMS only with a key set and only for people without the app", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Hotel lobby", pickupAt: null });
    const scheduled = async () => await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((f) => f.name.startsWith("sms")).length);
    const notice = async () => await t.run(async (ctx) => {
      const profile = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
      await addNotification(ctx, { tenantId: profile.tenantId, profileId: profile._id, type: "booking", title: "Driver assigned!", body: "On the way.", bookingId });
    });
    await notice();
    expect(await scheduled()).toBe(0);
    vi.stubEnv("SEMAPHORE_API_KEY", "test-key");
    // A demo or local backend never texts: its phone numbers are made up.
    vi.stubEnv("DEMO_MODE", "true");
    await notice();
    expect(await scheduled()).toBe(0);
    vi.stubEnv("DEMO_MODE", undefined);
    vi.stubEnv("CONVEX_CLOUD_URL", "https://kadao-test.convex.cloud");
    await notice();
    expect(await scheduled()).toBe(1);
    const sms = await t.query(internal.sms.toSend, { notificationId: (await t.run(async (ctx) => (await ctx.db.query("notifications").order("desc").first())!._id)) });
    expect(sms === null || /^09\d{9}$/.test(sms.number)).toBe(true);
  });
});
