import { driverChecklist, guideChecklist, resortChecklist, restaurantChecklist, type Checklist } from "@kadao/core";
import { v } from "convex/values";

import { query } from "./_generated/server";
import { signedInProfile } from "./lib/auth";
import { localDate } from "./lib/time";

/**
 * "Get verified" (G-06, decided 2026-12-14): the signed-in partner's checklist for their active role. Verified (blue
 * badge) when every item is done; until then the listing shows, inquiries go through Kadao, and there are no online
 * bookings, payouts or jobs. Papers are checked by an admin; an expired one drops the partner back to Pending.
 */
export const mine = query({
  args: {},
  returns: v.union(v.null(), v.object({
    kind: v.union(v.literal("resort"), v.literal("restaurant"), v.literal("guide"), v.literal("driver"), v.literal("boat")),
    items: v.array(v.object({ id: v.string(), label: v.string(), done: v.boolean(), detail: v.optional(v.string()), paper: v.optional(v.boolean()) })),
    verified: v.boolean(),
  })),
  handler: async (ctx) => {
    const me = await signedInProfile(ctx);
    if (!me) return null;
    const today = localDate(Date.now());
    const out = (kind: "resort" | "restaurant" | "guide" | "driver" | "boat", c: Checklist) => ({ kind, items: c.items, verified: c.verified });
    if (me.activeRole === "resort") {
      const r = await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).eq("ownerId", me._id)).first();
      if (!r) return null;
      const rooms = await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", r._id)).take(50);
      return out("resort", resortChecklist({
        permitOnFile: r.permit?.status === "on_file", permitExpiresOn: r.permit?.expiresOn ?? null,
        payoutAccount: !!r.payoutAccount, ratedRooms: rooms.filter((room) => room.nightlyRate > 0).length,
      }, today));
    }
    if (me.activeRole === "restaurant") {
      const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
      if (!r) return null;
      const menu = await ctx.db.query("menuItems").withIndex("by_restaurantId", (q) => q.eq("restaurantId", r._id)).take(10);
      return out("restaurant", restaurantChecklist({ permit: r.permit ?? null, payoutAccount: !!r.payoutAccount, menuItems: menu.length }, today));
    }
    if (me.activeRole === "guide") {
      const g = await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique();
      if (!g) return null;
      return out("guide", guideChecklist({ certificate: g.certificateUnchecked ? null : g.certificate, hourlyRate: g.rates.hourly }, today));
    }
    if (me.activeRole === "driver") {
      const d = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique();
      if (!d) return null;
      const boat = d.vehicle === "boat";
      return out(boat ? "boat" : "driver", driverChecklist({
        boat, licenseExpiresOn: d.papers?.licenseExpiresOn ?? null, registrationExpiresOn: d.papers?.registrationExpiresOn ?? null, plate: d.plate, seats: d.seats ?? null,
      }, today));
    }
    return null;
  },
});
