import { describe, expect, it } from "vitest";

import { seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { localDate } from "./lib/time";

const HOUR = 60 * 60 * 1000;
function visit(hours: number) {
  const at = Date.now() + hours * HOUR;
  const manila = new Date(at + 8 * HOUR);
  return { date: localDate(at), time: `${String(manila.getUTCHours()).padStart(2, "0")}:${String(manila.getUTCMinutes()).padStart(2, "0")}` };
}

async function find(t: TestBackend, name: string) {
  return await t.run(async (ctx) => {
    const r = (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), name)).first())!;
    const items = await ctx.db.query("menuItems").withIndex("by_restaurantId", (q) => q.eq("restaurantId", r._id)).collect();
    return { restaurantId: r._id, item: items[0]! };
  });
}

describe("restaurant services: pickup, delivery and events", () => {
  it("lists each restaurant's services and ways to get the meal", async () => {
    const t = await seededBackend();
    const list = (await t.query(api.restaurants.list, { tenantSlug: "bolinao", paginationOpts: { numItems: 24, cursor: null } })).page;
    expect(list.find((r) => r.name === "Kubo sa Dagat")).toMatchObject({ methods: ["dine_in", "pickup", "delivery"], deliveryFee: 5000, acceptsEvents: true });
    expect(list.find((r) => r.name === "Lighthouse Grill"), "no owner account: nobody could answer").toMatchObject({ methods: [], acceptsEvents: false });
    expect(list.find((r) => r.name === "Bolinao Bay Pavilion")).toMatchObject({ methods: ["pickup"], acceptsEvents: true, eventCapacity: 120 });
  });

  it("adds the restaurant's delivery fee to the business share and needs an address", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const k = await find(t, "Kubo sa Dagat");
    const base = { restaurantId: k.restaurantId, ...visit(2), pax: 1, note: "", items: [{ menuItemId: k.item._id, qty: 1 }] };
    await expect(tourist.mutation(api.restaurantOrders.create, { ...base, fulfillment: "delivery", deliveryAddress: "" })).rejects.toThrow(/invalid_delivery_address/);
    // An optional map pin must be in the Philippines.
    await expect(tourist.mutation(api.restaurantOrders.create, { ...base, fulfillment: "delivery", deliveryAddress: "Room 4, Puerto del Sol, Patar", deliveryPin: { lat: 51.5, lng: -0.12 } })).rejects.toThrow(/invalid_location/);
    const pin = { lat: 16.3631, lng: 119.8164 };
    const orderId = await tourist.mutation(api.restaurantOrders.create, { ...base, fulfillment: "delivery", deliveryAddress: "Room 4, Puerto del Sol, Patar", deliveryPin: pin });
    const o = await tourist.query(api.restaurantOrders.get, { orderId });
    expect(o).toMatchObject({ fulfillment: "delivery", deliveryAddress: "Room 4, Puerto del Sol, Patar", deliveryPin: pin });
    expect(o.quote.total).toBe(k.item.price + 5000 + 1000);
    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
    const charge = await t.run(async (ctx) => (await ctx.db.get("gatewayCharges", (await ctx.db.get("restaurantOrders", orderId))!.chargeId!))!);
    expect(charge).toMatchObject({ businessShare: k.item.price + 5000, kadaoFee: 1000 });
    expect(await tourist.query(api.receipts.get, { kind: "order", transactionId: orderId })).toMatchObject({
      title: "Food order receipt", amount: o.quote.total, reference: charge.reference,
      lines: expect.arrayContaining([{ label: "Delivery fee", value: 5000 }]),
    });
  });

  it("takes pre-orders only while the restaurant is open, once the owner set weekly hours", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    const tourist = await signInAs(t, "tourist");
    const k = await find(t, "Kubo sa Dagat");
    await expect(owner.mutation(api.restaurants.updateHours, { hours: { open: "21:00", close: "10:00", closedDays: [] } })).rejects.toThrow(/invalid_opening_hours/);
    // Open every day except the visit's weekday: the order is refused.
    // Noon: the test also runs late at night, when no opening hours could hold the visit.
    const v = { ...visit(26), time: "12:00" };
    const weekday = new Date(`${v.date}T00:00:00Z`).getUTCDay();
    await owner.mutation(api.restaurants.updateHours, { hours: { open: "00:00", close: "23:59", closedDays: [weekday] } });
    expect((await t.query(api.restaurants.get, { tenantSlug: "bolinao", restaurantId: k.restaurantId }))?.hours).toMatchObject({ closedDays: [weekday] });
    const base = { restaurantId: k.restaurantId, ...v, pax: 1, note: "", items: [{ menuItemId: k.item._id, qty: 1 }] };
    await expect(tourist.mutation(api.restaurantOrders.create, base)).rejects.toThrow(/restaurant_closed_then/);
    // Open that day for the whole visit window: accepted.
    const [hh] = v.time.split(":").map(Number) as [number];
    await owner.mutation(api.restaurants.updateHours, { hours: { open: `${String(hh).padStart(2, "0")}:00`, close: hh === 23 ? "23:59" : `${String(hh + 1).padStart(2, "0")}:00`, closedDays: [] } });
    await expect(tourist.mutation(api.restaurantOrders.create, base)).resolves.toBeTruthy();
    const mine = await owner.query(api.restaurants.mine, {});
    expect(mine?.restaurant.openingHours).toMatch(/daily$/);
  });

  it("refuses a way of serving the restaurant does not offer", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const p = await find(t, "Bolinao Bay Pavilion");
    await expect(tourist.mutation(api.restaurantOrders.create, { restaurantId: p.restaurantId, ...visit(2), pax: 2, note: "", items: [{ menuItemId: p.item._id, qty: 1 }] })).rejects.toThrow(/fulfillment_unavailable/);
    const id = await tourist.mutation(api.restaurantOrders.create, { restaurantId: p.restaurantId, ...visit(2), pax: 1, note: "", fulfillment: "pickup", items: [{ menuItemId: p.item._id, qty: 1 }] });
    expect((await tourist.query(api.restaurantOrders.get, { orderId: id })).quote.deliveryFee).toBe(0);
  });

  it("owners set services; invalid settings are refused", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    const settings = { acceptsPreorders: true, fulfillment: { dineIn: false, pickup: false, delivery: true }, deliveryFee: 4000, deliveryArea: "", acceptsEvents: false, eventCapacity: 0, eventDetails: "" };
    await expect(owner.mutation(api.restaurants.updateServices, settings)).rejects.toThrow(/invalid_services/);
    await owner.mutation(api.restaurants.updateServices, { ...settings, deliveryArea: "Patar only" });
    expect((await owner.query(api.restaurants.mine, {}))!.restaurant).toMatchObject({ methods: ["delivery"], deliveryFee: 4000, acceptsEvents: false });
  });

  it("event inquiries: within capacity, answered by the venue, cancellable by the customer", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const p = await find(t, "Bolinao Bay Pavilion");
    const when = visit(72);
    const base = { restaurantId: p.restaurantId, ...when, occasion: "Debut", message: "" };
    await expect(tourist.mutation(api.restaurantEvents.request, { ...base, guests: 500 })).rejects.toThrow(/invalid_event_guests/);
    await expect(tourist.mutation(api.restaurantEvents.request, { ...base, ...visit(2), guests: 50 })).rejects.toThrow(/invalid_event_time/);
    const lighthouse = await find(t, "Lighthouse Grill");
    await expect(tourist.mutation(api.restaurantEvents.request, { ...base, restaurantId: lighthouse.restaurantId, guests: 20 })).rejects.toThrow(/restaurant_not_found|events_unavailable/);

    const eventId = await tourist.mutation(api.restaurantEvents.request, { ...base, guests: 80 });
    const venue = await signInAs(t, "venue");
    const other = await signInAs(t, "restaurant");
    await expect(other.mutation(api.restaurantEvents.answer, { eventId, accept: true, reply: "Yes" })).rejects.toThrow(/request_not_found/);
    expect((await venue.query(api.restaurantEvents.inbox, { today: localDate(Date.now()) })).find((e) => e._id === eventId)).toMatchObject({ guestFirstName: "Marc", guests: 80 });
    await venue.mutation(api.restaurantEvents.answer, { eventId, accept: true, reply: "Available. ₱450 per head; 30% deposit by GCash." });
    expect((await tourist.query(api.restaurantEvents.mine, { today: localDate(Date.now()) })).find((e) => e._id === eventId)).toMatchObject({ status: "accepted", reply: "Available. ₱450 per head; 30% deposit by GCash." });
    await tourist.mutation(api.restaurantEvents.cancel, { eventId });
    expect((await tourist.query(api.restaurantEvents.mine, { today: localDate(Date.now()) })).find((e) => e._id === eventId)?.status).toBe("cancelled");
  });
});

describe("order phases the customer follows", () => {
  it("delivery goes preparing → cooking → ready → out for delivery → delivered, with a notice at each step", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const k = await find(t, "Kubo sa Dagat");
    const orderId = await tourist.mutation(api.restaurantOrders.create, { restaurantId: k.restaurantId, ...visit(2), pax: 1, note: "", fulfillment: "delivery", deliveryAddress: "Puerto del Sol, Patar", items: [{ menuItemId: k.item._id, qty: 1 }] });
    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
    const owner = await signInAs(t, "restaurant");
    await owner.mutation(api.restaurantOrders.respond, { orderId, accept: true });
    const seen = [];
    for (let i = 0; i < 3; i++) {
      await owner.mutation(api.restaurantOrders.advance, { orderId });
      seen.push((await tourist.query(api.restaurantOrders.get, { orderId })).status);
    }
    // Out for delivery needs one of the restaurant's own riders.
    await expect(owner.mutation(api.restaurantOrders.advance, { orderId })).rejects.toThrow(/rider_not_found/);
    const rider = (await owner.query(api.restaurants.mine, {}))!.riders[0]!;
    await owner.mutation(api.restaurantOrders.advance, { orderId, riderId: rider._id });
    seen.push((await tourist.query(api.restaurantOrders.get, { orderId })).status);
    expect(seen).toEqual(["preparing", "cooking", "ready", "out_for_delivery"]);

    // The rider opens the link and shares GPS; the customer sees the rider and the position.
    const token = (await owner.query(api.restaurantOrders.inbox, {})).find((x) => x._id === orderId)!.riderToken!;
    expect(await t.query(api.restaurantOrders.riderJob, { token })).toMatchObject({ address: "Puerto del Sol, Patar", customer: "Marc" });
    await expect(t.mutation(api.restaurantOrders.riderPing, { token, lat: 40.7, lng: -74 })).rejects.toThrow(/invalid_location/);
    await t.mutation(api.restaurantOrders.riderPing, { token, lat: 16.39, lng: 119.89 });
    expect((await tourist.query(api.restaurantOrders.get, { orderId })).rider).toMatchObject({ name: rider.name, plate: rider.plate, location: { lat: 16.39, lng: 119.89 } });
    // A ping lives in its own row, never on the order (so it does not re-run every order list).
    const orderBefore = await t.run((ctx) => ctx.db.get("restaurantOrders", orderId));
    expect(orderBefore?.riderLocation).toBeUndefined();
    // A second ping right away is accepted but not stored (server throttle).
    await t.mutation(api.restaurantOrders.riderPing, { token, lat: 16.4, lng: 119.9 });
    expect((await tourist.query(api.restaurantOrders.get, { orderId })).rider?.location).toMatchObject({ lat: 16.39, lng: 119.89 });
    expect(await t.query(api.restaurantOrders.riderJob, { token: "0".repeat(36) })).toBeNull();
    await expect(owner.mutation(api.restaurantOrders.advance, { orderId })).rejects.toThrow(/invalid_order_step/);
    await owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "served" });
    const done = await tourist.query(api.restaurantOrders.get, { orderId });
    expect(done.status).toBe("served");
    expect(done.rider?.location).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("liveRiderLocations").collect())).toEqual([]);
    // The rider's link stops working once delivered.
    expect(await t.query(api.restaurantOrders.riderJob, { token })).toBeNull();
    expect(Object.keys(done.phaseAt).sort()).toEqual(["confirmed", "cooking", "out_for_delivery", "preparing", "ready", "served"]);
    const titles = await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).map((n) => n.title));
    expect(titles).toEqual(expect.arrayContaining(["Order cooking", "Order ready", "Order on the way"]));
  });
});

describe("restaurant riders", () => {
  it("delivery needs an active rider; riders are validated and private to their restaurant", async () => {
    const t = await seededBackend();
    const venue = await signInAs(t, "venue");
    const settings = { acceptsPreorders: true, fulfillment: { dineIn: false, pickup: true, delivery: true }, deliveryFee: 3000, deliveryArea: "Poblacion", acceptsEvents: true, eventCapacity: 120, eventDetails: "" };
    await expect(venue.mutation(api.restaurants.updateServices, settings)).rejects.toThrow(/invalid_services/);
    await expect(venue.mutation(api.restaurants.saveRider, { name: "Ben", phone: "abc", plate: "XY 1", vehicle: "Motorcycle", active: true })).rejects.toThrow(/invalid_rider/);
    const riderId = await venue.mutation(api.restaurants.saveRider, { name: "Ben Ramos", phone: "0917 555 1234", plate: "xy 9012", vehicle: "Motorcycle", active: true });
    expect((await venue.query(api.restaurants.mine, {}))!.riders[0]).toMatchObject({ phone: "09175551234", plate: "XY 9012" });
    await venue.mutation(api.restaurants.updateServices, settings);
    const kubo = await signInAs(t, "restaurant");
    await expect(kubo.mutation(api.restaurants.saveRider, { riderId, name: "Ben Ramos", phone: "09175551234", plate: "XY 9012", vehicle: "Motorcycle", active: false })).rejects.toThrow(/rider_not_found/);
  });
});


describe("bug sweep: nothing is held or blocked forever", () => {
  it("refunds unconfirmed orders after the visit even if cooking started", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "restaurant");
    const k = await find(t, "Kubo sa Dagat");
    const place = async () => {
      const orderId = await tourist.mutation(api.restaurantOrders.create, { restaurantId: k.restaurantId, ...visit(2), pax: 1, note: "", items: [{ menuItemId: k.item._id, qty: 1 }] });
      await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
      await owner.mutation(api.restaurantOrders.respond, { orderId, accept: true });
      return orderId;
    };
    const neverCooked = await place();
    const cooked = await place();
    await owner.mutation(api.restaurantOrders.advance, { orderId: cooked });
    await owner.mutation(api.restaurantOrders.advance, { orderId: cooked });
    await t.mutation(internal.restaurantOrders.settleAbandoned, { orderId: neverCooked });
    await t.mutation(internal.restaurantOrders.settleAbandoned, { orderId: cooked });
    expect((await t.run((ctx) => ctx.db.get("restaurantOrders", neverCooked)))!.cancelledBy).toBe("kadao");
    const status = async (id: typeof cooked) => t.run(async (ctx) => {
      const o = (await ctx.db.get("restaurantOrders", id))!;
      return [o.status, (await ctx.db.get("gatewayCharges", o.chargeId!))!.status];
    });
    expect(await status(neverCooked)).toEqual(["cancelled", "refunded"]);
    expect(await status(cooked)).toEqual(["cancelled", "refunded"]);
  });

  it("an unpaid order too close to its visit stops counting against the unpaid limit", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const k = await find(t, "Kubo sa Dagat");
    const base = { restaurantId: k.restaurantId, pax: 1, note: "", items: [{ menuItemId: k.item._id, qty: 1 }] };
    const ids: Id<"restaurantOrders">[] = [];
    for (let i = 0; i < 3; i++) ids.push(await tourist.mutation(api.restaurantOrders.create, { ...base, ...visit(2) }));
    await expect(tourist.mutation(api.restaurantOrders.create, { ...base, ...visit(2) })).rejects.toThrow(/too_many_unpaid/);
    // Move one visit into the past few minutes: it can no longer be paid.
    const soon = visit(0.1);
    await t.run((ctx) => ctx.db.patch("restaurantOrders", ids[0]!, soon));
    await tourist.mutation(api.restaurantOrders.create, { ...base, ...visit(2) });
    expect((await t.run((ctx) => ctx.db.get("restaurantOrders", ids[0]!)))!.status).toBe("cancelled");
  });

  it("event inquiries past their date show as expired and can't be answered; sales count gateway fees", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const venue = await signInAs(t, "venue");
    const seeded = (await tourist.query(api.restaurantEvents.mine, { today: localDate(Date.now()) }))[0]!;
    await t.run((ctx) => ctx.db.patch("restaurantEvents", seeded._id, { date: localDate(Date.now() - 2 * 24 * HOUR) }));
    expect((await tourist.query(api.restaurantEvents.mine, { today: localDate(Date.now()) }))[0]!.status).toBe("expired");
    await expect(venue.mutation(api.restaurantEvents.answer, { eventId: seeded._id, accept: true, reply: "Yes we can" })).rejects.toThrow(/request_expired/);

    const admin = await signInAs(t, "admin");
    const s = await admin.query(api.sales.summary, { days: 30, onDate: localDate(Date.now()) });
    // The seeded served pickup order: ₱10 Kadao fee, ₱680 to the restaurant.
    expect(s.marketplace).toMatchObject({ orders: 1, kadaoFees: 1000, businessShare: 68000 });
  });
});

describe("code review fixes", () => {
  it("a delivery is closed only after it went out with a rider; the customer is told; a suspended owner's orders can't be paid", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "restaurant");
    const k = await find(t, "Kubo sa Dagat");
    const orderId = await tourist.mutation(api.restaurantOrders.create, { restaurantId: k.restaurantId, ...visit(2), pax: 1, note: "", fulfillment: "delivery", deliveryAddress: "Puerto del Sol, Patar", items: [{ menuItemId: k.item._id, qty: 1 }] });
    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
    await owner.mutation(api.restaurantOrders.respond, { orderId, accept: true });
    for (let i = 0; i < 3; i++) await owner.mutation(api.restaurantOrders.advance, { orderId }); // ready
    await expect(owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "served" })).rejects.toThrow(/invalid_order_step/);
    await expect(owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "no_show" })).rejects.toThrow(/invalid_order_step/);
    const rider = (await owner.query(api.restaurants.mine, {}))!.riders[0]!;
    await owner.mutation(api.restaurantOrders.advance, { orderId, riderId: rider._id });
    await owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "served" });
    const titles = await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).map((n) => n.title));
    expect(titles).toContain("Delivered: " + (await tourist.query(api.restaurantOrders.get, { orderId })).code);

    const unpaid = await tourist.mutation(api.restaurantOrders.create, { restaurantId: k.restaurantId, ...visit(2), pax: 1, note: "", items: [{ menuItemId: k.item._id, qty: 1 }] });
    await t.run(async (ctx) => {
      const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "restaurant")).unique())!;
      await ctx.db.patch("profiles", p._id, { suspended: true });
    });
    await expect(tourist.mutation(api.restaurantOrders.pay, { orderId: unpaid, method: "gcash" })).rejects.toThrow(/restaurant_not_taking_orders/);
  });
});
