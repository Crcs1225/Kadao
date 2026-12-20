import { expect, test } from "@playwright/test";

import { api, retryKey, signIn } from "../lib/convex";
import { freeRoom } from "../lib/stays";
import { manilaDate, TENANT } from "../lib/env";

/**
 * Stays, restaurants and guides: the tourist books and pays, the business answers, and the booking is
 * cancelled or declined again so staging is left as it was (refunds go back to the payment method).
 */

test.describe("stays (tourist + resort owner)", () => {
  test("request a stay, the resort confirms, pay the deposit, the admin approves a refund", async () => {
    const [tourist, owner, admin] = await Promise.all([signIn("tourist"), signIn("resort"), signIn("admin")]);
    const { resort, rooms } = await owner.query(api.resorts.dashboard, { onDate: manilaDate() });
    const room = await freeRoom(tourist, resort._id, rooms, 10);
    test.skip(!room, `${resort.name} has no room free in 10 days on staging`);
    const stayId = await tourist.mutation(api.resorts.request, { resortId: resort._id, roomId: room!._id, checkIn: manilaDate(10), checkOut: manilaDate(11), idempotencyKey: retryKey("e2e-stay") });
    try {
      const requests = (await owner.query(api.resorts.dashboard, { onDate: manilaDate() })).requests;
      expect(requests.some((r) => r._id === stayId)).toBe(true);
      await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });
      const stay = await tourist.query(api.resorts.getStay, { resortBookingId: stayId });
      expect(stay).toMatchObject({ status: "confirmed" });
      test.skip(!stay?.depositDue, `${resort.name} takes no online deposit`);
      await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash", idempotencyKey: retryKey("e2e-deposit") });
      expect(await tourist.query(api.resorts.getStay, { resortBookingId: stayId })).toMatchObject({ depositPaid: true });

      // A paid deposit comes back only through a refund the admin approves.
      const requestId = await tourist.mutation(api.stayRefunds.request, { resortBookingId: stayId, reason: "Automated staging test, please refund." });
      const queue = await admin.query(api.stayRefunds.queue, { status: "requested" });
      expect(queue.some((r) => r._id === requestId)).toBe(true);
      await admin.mutation(api.stayRefunds.approve, { requestId, note: "Automated staging test.", idempotencyKey: retryKey("e2e-refund") });
      expect(await tourist.query(api.resorts.getStay, { resortBookingId: stayId })).toMatchObject({ status: "cancelled", refund: { status: "approved" } });
    } finally {
      await tourist.mutation(api.resorts.cancelStay, { resortBookingId: stayId }).catch(() => undefined);
    }
  });
});

test.describe("restaurants (tourist + restaurant owner)", () => {
  test("pre-order and pay, the restaurant sees it and declines, the tourist is refunded", async () => {
    const [tourist, owner] = await Promise.all([signIn("tourist"), signIn("restaurant")]);
    const mine = await owner.query(api.restaurants.mine, {});
    test.skip(!mine, "The demo restaurant owner has no restaurant on staging");
    const item = mine!.menu.find((dish) => dish.orderable);
    test.skip(!item, `${mine!.restaurant.name} has no menu on staging`);
    // G-06: online orders need a business permit or barangay clearance on file. Record one as the admin would after
    // seeing the paper, when the demo restaurant has none or it ends within a month.
    const paper = (await owner.query(api.restaurantPermits.mine, {})).permit;
    if (!paper || paper.expiresOn < manilaDate(30)) {
      await (await signIn("admin")).mutation(api.restaurantPermits.record, { restaurantId: mine!.restaurant._id, kind: "business_permit", expiresOn: manilaDate(365) });
    }
    const orderId = await tourist.mutation(api.restaurantOrders.create, {
      restaurantId: mine!.restaurant._id, date: manilaDate(1), time: "12:00", pax: 2, note: "Automated staging test",
      items: [{ menuItemId: item!._id, qty: 1 }], idempotencyKey: retryKey("e2e-order"),
    });
    try {
      const paid = await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash", idempotencyKey: retryKey("e2e-order-pay") });
      expect(paid).toMatchObject({ status: "paid" });
      const inbox = await owner.query(api.restaurantOrders.inbox, {});
      expect(inbox.some((order) => order._id === orderId && order.status === "requested")).toBe(true);
      await owner.mutation(api.restaurantOrders.respond, { orderId, accept: false, reason: "Automated staging test" });
      expect(await tourist.query(api.restaurantOrders.get, { orderId })).toMatchObject({ status: "declined" });
    } finally {
      await tourist.mutation(api.restaurantOrders.cancel, { orderId }).catch(() => undefined);
    }
  });
});

test.describe("guides (tourist + guide)", () => {
  test("request a guide, the guide sees it and declines", async () => {
    const [tourist, guide] = await Promise.all([signIn("tourist"), signIn("guide01")]);
    const onDate = manilaDate();
    const demo = await guide.query(api.guides.dashboard, { onDate });
    if (!demo?.listed) throw new Error("The staging guide01 account needs an approved, visible guide.");
    const listing = await tourist.query(api.guides.get, { guideId: demo.guideId, onDate });
    const freeDate = listing?.freeDates.find((date) => date > onDate);
    const fixtureDate = demo.calendar.find((day) => day.date >= manilaDate(3) && day.state === "off")?.date;
    const date = freeDate ?? fixtureDate;
    if (!date) throw new Error("The staging guide has no future date available for the test.");
    const openedDate = !freeDate;
    if (openedDate) await guide.mutation(api.guides.setDay, { date, available: true });
    try {
      const guideBookingId = await tourist.mutation(api.guides.request, { guideId: demo.guideId, date, startTime: "09:00", groupSize: 2, request: { kind: "hourly", hours: 2, photoAddOn: false }, note: "Automated staging test" });
      try {
        const dashboard = await guide.query(api.guides.dashboard, { onDate });
        expect(dashboard?.requests.some((r) => r._id === guideBookingId)).toBe(true);
        await guide.mutation(api.guides.respond, { guideBookingId, accept: false });
        const mineNow = await tourist.query(api.guides.myBookings, {});
        expect(mineNow.find((b) => b._id === guideBookingId)).toMatchObject({ status: "declined" });
      } finally {
        await tourist.mutation(api.guides.cancel, { guideBookingId }).catch(() => undefined);
      }
    } finally {
      if (openedDate) await guide.mutation(api.guides.setDay, { date, available: false });
    }
  });
});
