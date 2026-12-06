import { describe, expect, it, vi, afterEach } from "vitest";

import { seededBackend, signInAs, signUpTourist, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { localDate } from "./lib/time";

/** P2-14 refund claims with photo proof and escalation (TC-P2-14-01 … 05). */

const HOUR = 60 * 60 * 1000;
function visit(hours: number) {
  const at = Date.now() + hours * HOUR;
  const manila = new Date(at + 8 * HOUR);
  return { date: localDate(at), time: `${String(manila.getUTCHours()).padStart(2, "0")}:${String(manila.getUTCMinutes()).padStart(2, "0")}` };
}
type Client = Awaited<ReturnType<typeof signInAs>>;

afterEach(() => {
  vi.useRealTimers();
});

const photo = (actor: Awaited<ReturnType<typeof signInAs>>) =>
  actor.action(api.media.upload, { purpose: "restaurant_claim", mime: "image/jpeg", bytes: Uint8Array.of(255, 216, 255).buffer });

/** A paid, served dine-in order: 2 dishes. */
async function servedOrder(t: TestBackend) {
  const owner = await signInAs(t, "restaurant");
  const tourist = await signInAs(t, "tourist");
  const mine = (await owner.query(api.restaurants.mine, {}))!;
  const dish = mine.menu.find((i) => i.available)!;
  const orderId = await tourist.mutation(api.restaurantOrders.create, {
    restaurantId: mine.restaurant._id, ...visit(2), pax: 1, note: "", fulfillment: "dine_in", items: [{ menuItemId: dish._id, qty: 2 }],
  });
  await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
  await owner.mutation(api.restaurantOrders.respond, { orderId, accept: true });
  for (let i = 0; i < 3; i++) await owner.mutation(api.restaurantOrders.advance, { orderId });
  await owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "served" });
  const order = await tourist.query(api.restaurantOrders.get, { orderId });
  return { owner, tourist, orderId, itemsTotal: order.quote.itemsTotal, restaurantId: mine.restaurant._id };
}

async function fileClaim(t: TestBackend, tourist: Client, orderId: Id<"restaurantOrders">, amount: number) {
  return await tourist.mutation(api.restaurantClaims.file, { orderId, reason: "missing_item", details: "One dish never came to the table.", amount, photos: [await photo(tourist)] });
}

const deductions = (t: TestBackend) => t.run((ctx) => ctx.db.query("businessDeductions").collect());
const actions = (t: TestBackend) => t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).map((a) => a.action));

describe("P2-14 restaurant refund claims", () => {
  it("TC-P2-14-01 a claim above the items total, a second claim, or a non-image photo is refused", async () => {
    const t = await seededBackend();
    const { tourist, orderId, itemsTotal } = await servedOrder(t);
    await expect(fileClaim(t, tourist, orderId, itemsTotal + 1)).rejects.toThrow(/invalid_claim/);
    await expect(tourist.mutation(api.restaurantClaims.file, { orderId, reason: "other", details: "A text file", amount: 100, photos: [await t.run((ctx) => ctx.storage.store(new Blob(["text"], { type: "text/plain" })))] })).rejects.toThrow(/invalid_photo/);
    await fileClaim(t, tourist, orderId, itemsTotal);
    await expect(fileClaim(t, tourist, orderId, 100)).rejects.toThrow(/claim_already_filed/);
  });

  it("a claim needs a served order and closes after the claim window", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    const tourist = await signInAs(t, "tourist");
    const mine = (await owner.query(api.restaurants.mine, {}))!;
    const dish = mine.menu.find((i) => i.available)!;
    const unpaid = await tourist.mutation(api.restaurantOrders.create, { restaurantId: mine.restaurant._id, ...visit(2), pax: 1, note: "", fulfillment: "dine_in", items: [{ menuItemId: dish._id, qty: 1 }] });
    await expect(fileClaim(t, tourist, unpaid, 100)).rejects.toThrow(/claim_unavailable/);

    vi.useFakeTimers();
    const { tourist: same, orderId } = await servedOrder(t);
    expect((await same.query(api.restaurantClaims.forOrder, { orderId })).fileUntil).not.toBeNull();
    vi.advanceTimersByTime(49 * HOUR);
    await expect(fileClaim(t, same, orderId, 100)).rejects.toThrow(/claim_window_closed/);
  });

  it("TC-P2-14-02 an approved claim refunds the customer's method and is deducted from the restaurant's next payout, both audited", async () => {
    const t = await seededBackend();
    const { owner, tourist, orderId } = await servedOrder(t);
    const claimId = await fileClaim(t, tourist, orderId, 15000);
    expect((await owner.query(api.restaurantClaims.inbox, {}))[0]).toMatchObject({ _id: claimId, status: "open", amount: 15000, customerFirstName: "Marc" });
    await owner.mutation(api.restaurantClaims.answer, { claimId, kind: "refund", note: "Sorry, the sinigang ran out.", photos: [] });

    const view = await tourist.query(api.restaurantClaims.forOrder, { orderId });
    expect(view.claim).toMatchObject({ status: "refunded", refunded: { amount: 15000, by: "restaurant" } });
    const order = await tourist.query(api.restaurantOrders.get, { orderId });
    expect(order.payment).toMatchObject({ status: "released", refunded: 15000 });
    expect(await deductions(t)).toEqual([expect.objectContaining({ amount: 15000, status: "pending", claimId, business: expect.objectContaining({ kind: "restaurant" }) })]);
    expect(await actions(t)).toEqual(expect.arrayContaining(["claim.filed", "claim.refunded"]));
  });

  it("TC-P2-14-03 refunded in person moves no money and closes only when the customer confirms or the time passes", async () => {
    const t = await seededBackend();
    vi.useFakeTimers();
    const { owner, tourist, orderId } = await servedOrder(t);
    const claimId = await fileClaim(t, tourist, orderId, 10000);
    await owner.mutation(api.restaurantClaims.answer, { claimId, kind: "in_person", note: "Gave ₱100 back at the counter.", photos: [await photo(owner)] });
    expect((await tourist.query(api.restaurantClaims.forOrder, { orderId })).claim).toMatchObject({ status: "in_person" });
    expect(await deductions(t)).toEqual([]);
    expect((await tourist.query(api.restaurantOrders.get, { orderId })).payment?.refunded).toBe(0);

    vi.advanceTimersByTime(71 * HOUR);
    await t.finishInProgressScheduledFunctions();
    expect((await tourist.query(api.restaurantClaims.forOrder, { orderId })).claim?.status).toBe("in_person");
    vi.advanceTimersByTime(2 * HOUR);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await tourist.query(api.restaurantClaims.forOrder, { orderId })).claim).toMatchObject({ status: "closed", closedHow: "time_passed" });
  });

  it("the customer can confirm an in-person refund", async () => {
    const t = await seededBackend();
    const { owner, tourist, orderId } = await servedOrder(t);
    const claimId = await fileClaim(t, tourist, orderId, 10000);
    await owner.mutation(api.restaurantClaims.answer, { claimId, kind: "in_person", note: "Paid back in cash.", photos: [] });
    await tourist.mutation(api.restaurantClaims.confirmInPerson, { claimId });
    expect((await tourist.query(api.restaurantClaims.forOrder, { orderId })).claim).toMatchObject({ status: "closed", closedHow: "customer_confirmed" });
  });

  it("TC-P2-14-04 a declined claim the customer escalates appears in admin Disputes, the restaurant is told, and the admin's refund is final", async () => {
    const t = await seededBackend();
    const { owner, tourist, orderId } = await servedOrder(t);
    const claimId = await fileClaim(t, tourist, orderId, 20000);
    await expect(tourist.mutation(api.restaurantClaims.escalate, { claimId, note: "Too early to escalate" })).rejects.toThrow(/claim_cannot_escalate/);
    await owner.mutation(api.restaurantClaims.answer, { claimId, kind: "decline", note: "All dishes were served.", photos: [await photo(owner)] });
    await tourist.mutation(api.restaurantClaims.escalate, { claimId, note: "Here is my receipt showing one dish." });

    const admin = await signInAs(t, "admin");
    const d = await admin.query(api.restaurantClaims.disputes, {});
    expect(d.open).toHaveLength(1);
    expect(d.open[0]).toMatchObject({ _id: claimId, status: "escalated", escalationNote: "Here is my receipt showing one dish.", answer: { kind: "decline" } });
    expect(d.open[0]!.photos).toHaveLength(1);
    expect(d.open[0]!.answer!.photos).toHaveLength(1);
    const ownerInbox = await t.run(async (ctx) => {
      const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "restaurant")).unique())!;
      return (await ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", p._id)).collect()).map((n) => n.title);
    });
    expect(ownerInbox).toContain("Claim taken to Kadao");

    await expect(owner.mutation(api.restaurantClaims.answer, { claimId, kind: "refund", note: "", photos: [] })).rejects.toThrow(/claim_not_open/);
    await admin.mutation(api.restaurantClaims.decide, { claimId, outcome: "refund", amount: 12000, note: "Receipt matches one missing dish." });
    expect((await tourist.query(api.restaurantClaims.forOrder, { orderId })).claim).toMatchObject({ status: "refunded", refunded: { amount: 12000, by: "kadao" } });
    expect(await deductions(t)).toEqual([expect.objectContaining({ amount: 12000, status: "pending" })]);
    await expect(admin.mutation(api.restaurantClaims.decide, { claimId, outcome: "close", note: "Second decision" })).rejects.toThrow(/claim_not_open/);
    expect((await admin.query(api.restaurantClaims.disputes, {})).open).toHaveLength(0);
    expect((await admin.query(api.restaurantClaims.decidedDisputesPage, { paginationOpts: { numItems: 10, cursor: null } })).page.map((c) => c._id)).toEqual([claimId]);
    expect((await owner.query(api.restaurantClaims.decidedPage, { paginationOpts: { numItems: 10, cursor: null } })).page.map((c) => c._id)).toEqual([claimId]);
    expect(await owner.query(api.restaurantClaims.inbox, {})).toEqual([]);
    expect(await actions(t)).toEqual(expect.arrayContaining(["claim.declined", "claim.escalated", "claim.decided_refund"]));
  });

  it("an unanswered claim can be escalated after the answer time", async () => {
    const t = await seededBackend();
    vi.useFakeTimers();
    const { tourist, orderId } = await servedOrder(t);
    const claimId = await fileClaim(t, tourist, orderId, 5000);
    vi.advanceTimersByTime(49 * HOUR);
    await tourist.mutation(api.restaurantClaims.escalate, { claimId, note: "The restaurant never answered." });
    expect((await tourist.query(api.restaurantClaims.forOrder, { orderId })).claim?.status).toBe("escalated");
  });

  it("TC-P2-14-05 another customer or another restaurant cannot read the claim or its photos", async () => {
    const t = await seededBackend();
    const { tourist, orderId, restaurantId } = await servedOrder(t);
    const claimId = await fileClaim(t, tourist, orderId, 5000);

    const stranger = await signUpTourist(t, "stranger@example.com");
    await expect(stranger.query(api.restaurantClaims.forOrder, { orderId })).rejects.toThrow(/order_not_found/);
    await expect(stranger.mutation(api.restaurantClaims.escalate, { claimId, note: "Not mine to escalate" })).rejects.toThrow(/claim_not_found/);

    // A second restaurant owner sees only their own restaurant's claims.
    const other = await signUpTourist(t, "other-owner@example.com");
    await t.run(async (ctx) => {
      const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "other-owner@example.com")).unique())!;
      await ctx.db.patch("profiles", p._id, { roles: ["restaurant"], activeRole: "restaurant" });
      const r = (await ctx.db.query("restaurants").collect()).find((x) => x._id !== restaurantId)!;
      await ctx.db.patch("restaurants", r._id, { ownerId: p._id });
    });
    expect(await other.query(api.restaurantClaims.inbox, {})).toEqual([]);
    await expect(other.mutation(api.restaurantClaims.answer, { claimId, kind: "decline", note: "Not my restaurant", photos: [] })).rejects.toThrow(/claim_not_found/);
    await expect(tourist.query(api.restaurantClaims.disputes, {})).rejects.toThrow(/forbidden/);
  });
});

describe("claim escalation deadline", () => {
  it("a declined claim can be taken to Kadao only within claimEscalateHours (7 days by default)", async () => {
    const t = await seededBackend();
    const { owner, tourist, orderId } = await servedOrder(t);
    const claimId = await fileClaim(t, tourist, orderId, 20000);
    await owner.mutation(api.restaurantClaims.answer, { claimId, kind: "decline", note: "All dishes were served.", photos: [await photo(owner)] });
    const until = (await tourist.query(api.restaurantClaims.forOrder, { orderId })).claim!.escalateUntil!;
    expect(until - Date.now()).toBeGreaterThan(167 * HOUR);
    vi.useFakeTimers({ now: until + HOUR, toFake: ["Date"] });
    await expect(tourist.mutation(api.restaurantClaims.escalate, { claimId, note: "Weeks later, please decide" })).rejects.toThrow(/claim_escalation_closed/);
  });
});

describe("claim photo retention", () => {
  it("deletes a claim's photos a year after it ended, and never those of a claim still under way", async () => {
    const t = await seededBackend();
    const { owner, tourist, orderId } = await servedOrder(t);
    const claimId = await fileClaim(t, tourist, orderId, 20000);
    await owner.mutation(api.restaurantClaims.answer, { claimId, kind: "decline", note: "All dishes were served.", photos: [await photo(owner)] });
    const until = (await tourist.query(api.restaurantClaims.forOrder, { orderId })).claim!.escalateUntil!;
    const files = await t.run(async (ctx) => { const c = (await ctx.db.get("restaurantClaims", claimId))!; return [...c.photos, ...c.answer!.photos]; });
    expect(files).toHaveLength(2);

    // Not yet: the claim ended (escalation window closed) less than a year ago.
    vi.useFakeTimers({ now: until + 300 * 24 * HOUR, toFake: ["Date"] });
    expect(await t.mutation(internal.restaurantClaims.purgeOldClaimPhotos, {})).toEqual({ purged: 0 });
    vi.useFakeTimers({ now: until + 366 * 24 * HOUR, toFake: ["Date"] });
    expect(await t.mutation(internal.restaurantClaims.purgeOldClaimPhotos, {})).toEqual({ purged: 1 });
    const after = await t.run(async (ctx) => {
      const c = (await ctx.db.get("restaurantClaims", claimId))!;
      return { c, stored: await Promise.all(files.map((id) => ctx.db.system.get("_storage", id))) };
    });
    expect(after.c).toMatchObject({ photos: [], status: "declined", amount: 20000 });
    expect(after.c.answer!.photos).toEqual([]);
    expect(after.c.photosPurgedAt).toBeTypeOf("number");
    expect(after.stored).toEqual([null, null]);
  });

  it("keeps the photos of an escalated claim however old", async () => {
    const t = await seededBackend();
    const { tourist, orderId } = await servedOrder(t);
    const claimId = await fileClaim(t, tourist, orderId, 20000);
    vi.useFakeTimers({ now: Date.now() + 49 * HOUR, toFake: ["Date"] });
    await tourist.mutation(api.restaurantClaims.escalate, { claimId, note: "The restaurant never answered." });
    vi.useFakeTimers({ now: Date.now() + 800 * 24 * HOUR, toFake: ["Date"] });
    expect(await t.mutation(internal.restaurantClaims.purgeOldClaimPhotos, {})).toEqual({ purged: 0 });
    expect((await t.run((ctx) => ctx.db.get("restaurantClaims", claimId)))!.photos).toHaveLength(1);
  });
});
