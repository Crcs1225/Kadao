import { describe, expect, it } from "vitest";

import { seededBackend, signInAs, signUpTourist } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";

const HOUR = 60 * 60 * 1000;
function visit(hours: number) {
  const at = Date.now() + hours * HOUR;
  const manila = new Date(at + 8 * HOUR);
  return { date: localDate(at), time: `${String(manila.getUTCHours()).padStart(2, "0")}:${String(manila.getUTCMinutes()).padStart(2, "0")}` };
}

/** A bookable half-day charter (the price must match the one shown). */
async function charter(c: Awaited<ReturnType<typeof signInAs>>, idempotencyKey: string) {
  const ride = { vehicle: "tricycle" as const, tripType: "half_day" as const, from: "terminal" };
  const q = await c.query(api.rideRates.quote, { tenantSlug: "bolinao", ...ride });
  if (!q || "unavailable" in q) throw new Error("no quote");
  return { ...ride, pickupAt: Date.now() + 3 * HOUR, expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total }, idempotencyKey };
}

describe("idempotency keys", () => {
  it("a retried create or payment with the same key returns the first result instead of acting twice", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const { restaurantId, menuItemId } = await t.run(async (ctx) => {
      const r = (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Kubo sa Dagat")).first())!;
      return { restaurantId: r._id, menuItemId: (await ctx.db.query("menuItems").withIndex("by_restaurantId", (q) => q.eq("restaurantId", r._id)).first())!._id };
    });
    const order = { restaurantId, ...visit(4), pax: 2, note: "", items: [{ menuItemId, qty: 1 }], idempotencyKey: "order-key-0000000001" };
    const first = await tourist.mutation(api.restaurantOrders.create, order);
    expect(await tourist.mutation(api.restaurantOrders.create, order)).toBe(first);
    await expect(tourist.mutation(api.restaurantOrders.create, { ...order, pax: 3 })).rejects.toThrow(/invalid_idempotency_key/);
    expect((await tourist.query(api.restaurantOrders.mine, {})).filter((o) => o._id === first)).toHaveLength(1);

    const pay = { orderId: first, method: "gcash" as const, idempotencyKey: "pay-key-000000000001" };
    const paid = await tourist.mutation(api.restaurantOrders.pay, pay);
    // Without the key a second call is refused (already paid); with it, the first result comes back.
    expect(await tourist.mutation(api.restaurantOrders.pay, pay)).toEqual(paid);
    await expect(tourist.mutation(api.restaurantOrders.pay, { orderId: first, method: "gcash" })).rejects.toThrow(/already_paid/);
    const profile = await tourist.query(api.me.profile, {});
    await t.run(async (ctx) => ctx.db.patch("profiles", profile!._id, { suspended: true }));
    await expect(tourist.mutation(api.restaurantOrders.pay, pay)).rejects.toThrow(/suspended/);
    const charges = await t.run(async (ctx) => (await ctx.db.query("gatewayCharges").collect()).filter((c) => c.subject.id === first));
    expect(charges).toHaveLength(1);
  });

  it("refuses a key used by another user or for another action, and malformed keys", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await tourist.mutation(api.bookings.createCharter, await charter(tourist, "ride-key-00000000001"));
    const other = await signUpTourist(t, "retry-test@example.test");
    await expect(other.mutation(api.bookings.createCharter, await charter(other, "ride-key-00000000001"))).rejects.toThrow(/invalid_idempotency_key/);
    await expect(tourist.mutation(api.refunds.request, { amount: 100, reason: "Going home", payout: { method: "gcash", accountName: "Marc", accountNumber: "09171234567" }, idempotencyKey: "ride-key-00000000001" })).rejects.toThrow(/invalid_idempotency_key/);
    await expect(tourist.mutation(api.bookings.createCharter, await charter(tourist, "short"))).rejects.toThrow(/invalid_idempotency_key/);
  });

  it("keeps external identities separate when checking retry keys", async () => {
    const t = await seededBackend();
    const issuer = "https://clerk.example.test";
    const key = "external-key-00000001";
    await t.run((ctx) => ctx.db.insert("idempotencyKeys", { key, owner: `${issuer}|user_first`, fn: "bookings.createCharter", result: null, createdAt: Date.now() }));
    const other = t.withIdentity({ issuer, subject: "user_second", tokenIdentifier: `${issuer}|user_second`, email: "second@example.test", emailVerified: true });
    await other.mutation(api.me.ensureProfile, {});
    await expect(other.mutation(api.bookings.createCharter, await charter(other as unknown as Awaited<ReturnType<typeof signInAs>>, key))).rejects.toThrow(/invalid_idempotency_key/);
  });

  it("old keys are purged", async () => {
    const t = await seededBackend();
    await t.run((ctx) => ctx.db.insert("idempotencyKeys", { key: "old-key-000000000001", owner: "x", fn: "f", result: null, createdAt: Date.now() - 2 * 24 * HOUR }));
    await t.mutation(internal.maintenance.purgeIdempotencyKeys, {});
    expect(await t.run((ctx) => ctx.db.query("idempotencyKeys").collect())).toHaveLength(0);
  });
});
