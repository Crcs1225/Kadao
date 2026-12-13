import { DEFAULT_RATE_CARD, oneWayFare, quoteCharter, RateCardError, rateCardProblems, roadKm, type RateCard, type TripType, type VehicleType } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import type { Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { ridePlaces, terminalPlace } from "./lib/rideRoutes";
import { canBrowseService, settingsInForce, tenantBySlug } from "./lib/tenant";
import { demoPaymentsEnabled } from "./lib/gateway";
import { localDate } from "./lib/time";
import { rateCard, tripType, vehicleType } from "./schema";

/**
 * Kadao's ride rate card (private charters, decided 2026-12-07). The Super Admin publishes a new
 * version; a booking keeps the version it was priced with. Until one is published, the starting
 * prices in packages/core charter.ts apply (version 0).
 */

export async function rateCardFor(ctx: QueryCtx, tenantId: Id<"tenants">): Promise<{ version: number; card: RateCard }> {
  const latest = await ctx.db.query("rideRates").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenantId)).order("desc").first();
  return latest ? { version: latest.version, card: latest.card } : { version: 0, card: DEFAULT_RATE_CARD };
}

type Place = { id: string; name: string; location?: { lat: number; lng: number } };

/**
 * Price a charter now: the rate card in force and Kadao's fees today. `from`/`to` are ride place ids;
 * half and whole day need only the pickup. Throws ConvexError codes the apps explain.
 */
export async function priceCharter(ctx: QueryCtx, tenantId: Id<"tenants">, input: { vehicle: VehicleType; tripType: TripType; from: string; to?: string }) {
  const tenant = await ctx.db.get("tenants", tenantId);
  if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
  const { version, card } = await rateCardFor(ctx, tenantId);
  if (version === 0 && !demoPaymentsEnabled()) throw new ConvexError({ code: "ride_rates_not_published" });
  const { version: settingsVersion, config } = await settingsInForce(ctx, tenant, localDate(Date.now()));
  const places: Place[] = await ridePlaces(ctx, tenantId);
  const origin = places.find((place) => place.id === input.from);
  const needsDropoff = input.tripType === "one_way" || input.tripType === "two_way";
  const destination = input.to === undefined ? undefined : places.find((place) => place.id === input.to);
  if (!origin || (needsDropoff && !destination) || (input.to !== undefined && !destination)) throw new ConvexError({ code: "ride_route_unavailable" });
  let km = 0;
  if (needsDropoff) {
    if (!origin.location || !destination!.location || origin.id === destination!.id) throw new ConvexError({ code: "ride_route_unavailable" });
    km = roadKm(origin.location, destination!.location, card.roadFactor);
  }
  try {
    const quote = quoteCharter(card, input.vehicle, input.tripType, km, config.fees);
    return { quote, rateVersion: version, settingsVersion, returnGapMinutes: config.queue.returnGapMinutes, card, origin, destination: destination ?? null };
  } catch (error) {
    if (error instanceof RateCardError) {
      throw new ConvexError({ code: card.vehicles[input.vehicle].enabled ? "ride_route_unavailable" : "vehicle_coming_soon" });
    }
    throw error;
  }
}

/** The `quote` and `charter` fields of a booking priced by `priceCharter` (paid in full online). */
export function charterBookingFields(priced: Awaited<ReturnType<typeof priceCharter>>, input: { vehicle: VehicleType; tripType: TripType; returnAt?: number }) {
  const { quote, rateVersion, settingsVersion } = priced;
  const terms = quote.terms;
  return {
    quote: {
      fare: quote.fare, bookingFee: quote.bookingFee, deposit: 0, total: quote.total,
      driverShare: quote.driverShare, platformShare: quote.platformShare,
      fareTableVersion: rateVersion, settingsVersion, prepaid: true,
    },
    charter: {
      vehicle: input.vehicle, tripType: input.tripType, rateVersion, km: terms.km,
      ...(terms.hours !== undefined ? { hours: terms.hours } : {}),
      ...(terms.includedKm !== undefined ? { includedKm: terms.includedKm } : {}),
      ...(terms.waitingFreeMinutes !== undefined ? { waitingFreeMinutes: terms.waitingFreeMinutes } : {}),
      ...(terms.waitingPerHour !== undefined ? { waitingPerHour: terms.waitingPerHour } : {}),
      ...(terms.overtimePerHour !== undefined ? { overtimePerHour: terms.overtimePerHour } : {}),
      ...(terms.extraKm !== undefined ? { extraKm: terms.extraKm } : {}),
      ...(input.returnAt !== undefined ? { returnAt: input.returnAt } : {}),
    },
  };
}

/** The first vehicle tourists can book now (tricycles first; others "coming soon"). */
export const firstBookableVehicle = (card: RateCard): VehicleType | undefined =>
  (["tricycle", "motorcycle", "car"] as const).find((type) => card.vehicles[type].enabled);

const charterInput = { vehicle: vehicleType, tripType, from: v.string(), to: v.optional(v.string()) };

/** The rate card and booking rules tourists see (public, like the catalog). */
export const current = query({
  args: { tenantSlug: v.string() },
  handler: async (ctx, { tenantSlug }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "rides"))) return null;
    return await rateCardFor(ctx, tenant._id);
  },
});

/** A price preview for the booking page (the server prices again when the ride is booked). */
export const quote = query({
  args: { tenantSlug: v.string(), ...charterInput },
  handler: async (ctx, { tenantSlug, ...input }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "rides"))) return null;
    try {
      const priced = await priceCharter(ctx, tenant._id, input);
      return { ...priced.quote, rateVersion: priced.rateVersion, settingsVersion: priced.settingsVersion, returnGapMinutes: priced.returnGapMinutes };
    } catch (error) {
      if (error instanceof ConvexError) return { unavailable: (error.data as { code: string }).code };
      throw error;
    }
  },
});

/** Super Admin: every version, newest first. */
export const versions = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "fares:approve");
    const rows = await ctx.db.query("rideRates").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", me.tenantId)).order("desc").take(20);
    return await Promise.all(rows.map(async (row) => ({
      version: row.version, publishedAt: row._creationTime, publishedBy: (await ctx.db.get("profiles", row.publishedBy))?.name ?? "Super admin",
    })));
  },
});

/** Super Admin: publish a new rate card. New bookings use it at once; booked rides keep their price. */
export const publish = mutation({
  args: { card: rateCard, expectedVersion: v.number() },
  returns: v.number(),
  handler: async (ctx, { card, expectedVersion }) => {
    const me = await requirePermission(ctx, "fares:approve");
    const problems = rateCardProblems(card);
    if (problems.length) throw new ConvexError({ code: "invalid_rate_card", problems });
    const { version } = await rateCardFor(ctx, me.tenantId);
    // Someone else published meanwhile: reload instead of overwriting their prices.
    if (version !== expectedVersion) throw new ConvexError({ code: "rate_card_changed", version });
    const next = version + 1;
    await ctx.db.insert("rideRates", { tenantId: me.tenantId, version: next, card, publishedBy: me._id });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "ride_rates.publish", entity: "rideRates", entityId: String(next), detail: `version ${next}` });
    return next;
  },
});

/**
 * One-way prices from the terminal to every place, for the first bookable vehicle (public: the
 * landing page, Discover and the dashboard show "ride from ₱…").
 */
export const priceList = query({
  args: { tenantSlug: v.string() },
  handler: async (ctx, { tenantSlug }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "rides"))) return null;
    const { card } = await rateCardFor(ctx, tenant._id);
    const vehicle = firstBookableVehicle(card);
    if (!vehicle) return null;
    const places = await ridePlaces(ctx, tenant._id);
    const start = places.find((place) => place.id === terminalPlace);
    if (!start?.location) return null;
    const rates = card.vehicles[vehicle];
    return {
      vehicle, from: start.name,
      /** Day-ride prices, for the suggested routes. */
      halfDay: rates.halfDay.price, wholeDay: rates.wholeDay.price,
      prices: places.filter((place) => place.id !== terminalPlace && place.location)
        .map((place) => ({ id: place.id, name: place.name, kind: place.kind, fare: oneWayFare(rates, roadKm(start.location!, place.location!, card.roadFactor)) })),
    };
  },
});
