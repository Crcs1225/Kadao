import { boatOffer, DEFAULT_RATE_CARD, oneWayFare, quoteBoat, quoteCharter, RateCardError, rateCardProblems, roadKm, routeTrip, townDistanceKm, type LandVehicle, type RateCard, type TripType, type VehicleType } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { destinationCoordinates, ridePlaces, terminalPlace, townCenter } from "./lib/rideRoutes";
import { canBrowseService, feeScheduleInForce, operationsVersionInForce, settingsInForce, tenantBySlug } from "./lib/tenant";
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

/** Gives a listing's estimated road km from the town center, with the road factor fares use. Null without a pin. */
export async function townDistance(ctx: QueryCtx, tenant: Doc<"tenants">) {
  const [center, { card }] = await Promise.all([townCenter(ctx, tenant), rateCardFor(ctx, tenant._id)]);
  return (location: { lat: number; lng: number } | undefined) => (center && location ? townDistanceKm(center, location, card.roadFactor) : null);
}

type Place = { id: string; name: string; location?: { lat: number; lng: number } };

/**
 * Price a charter now: the rate card in force and Kadao's fees today. `from`/`to` are ride place ids;
 * half and whole day need only the pickup. Throws ConvexError codes the apps explain.
 *
 * A boat (decided 2026-12-13) goes only to a spot labelled for boats (`to`, there and back) or on a route labelled for
 * boats (`route`, a half or whole day), from its landing, at its fixed price; `from` is not used.
 */
export async function priceCharter(ctx: QueryCtx, tenantId: Id<"tenants">, input: { vehicle: VehicleType; tripType: TripType; from: string; to?: string; route?: Id<"tours"> }) {
  const tenant = await ctx.db.get("tenants", tenantId);
  if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
  const { version, card } = await rateCardFor(ctx, tenantId);
  if (input.vehicle === "boat") return await priceBoat(ctx, tenant, { ...input, vehicle: "boat" }, version, card);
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
    const quote = quoteCharter(card, input.vehicle as LandVehicle, input.tripType, km, config.fees);
    return { quote, rateVersion: version, settingsVersion, returnGapMinutes: config.queue.returnGapMinutes, card, origin, destination: destination ?? null };
  } catch (error) {
    if (error instanceof RateCardError) {
      throw new ConvexError({ code: card.vehicles[input.vehicle as LandVehicle].enabled ? "ride_route_unavailable" : "vehicle_coming_soon" });
    }
    throw error;
  }
}

async function priceBoat(ctx: QueryCtx, tenant: Doc<"tenants">, input: { vehicle: "boat"; tripType: TripType; to?: string; route?: Id<"tours"> }, version: number, card: RateCard) {
  const { version: settingsVersion, config } = await settingsInForce(ctx, tenant, localDate(Date.now()));
  const priced = (quote: ReturnType<typeof quoteBoat>, origin: Place, destination: Place | null) =>
    ({ quote, rateVersion: version, settingsVersion, returnGapMinutes: config.queue.returnGapMinutes, card, origin, destination });
  if (input.route !== undefined) {
    const route = await ctx.db.get("tours", input.route);
    const offer = route && route.tenantId === tenant._id ? boatOffer(route) : null;
    if (!route || !offer || input.to !== undefined) throw new ConvexError({ code: "boat_unavailable" });
    if (input.tripType !== routeTrip(route.durationHours)) throw new ConvexError({ code: "route_needs_day_ride" });
    const origin = { id: `boat:route:${route._id}`, name: offer.landing, location: { lat: offer.landingLat, lng: offer.landingLng } };
    return priced(quoteBoat(offer, { kind: "route", hours: route.durationHours }, config.fees), origin, null);
  }
  const spot = input.to === undefined ? null
    : await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenant._id).eq("slug", input.to!)).unique();
  const offer = spot ? boatOffer(spot) : null;
  if (!spot || !offer || input.tripType !== "two_way") throw new ConvexError({ code: "boat_unavailable" });
  const origin = { id: `boat:${spot.slug}`, name: offer.landing, location: { lat: offer.landingLat, lng: offer.landingLng } };
  const destination = { id: spot.slug, name: spot.name, location: destinationCoordinates(tenant.slug, spot) };
  return priced(quoteBoat(offer, { kind: "spot" }, config.fees), origin, destination);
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
export const firstBookableVehicle = (card: RateCard): LandVehicle | undefined =>
  (["tricycle", "motorcycle", "car"] as const).find((type) => card.vehicles[type].enabled);

const charterInput = { vehicle: vehicleType, tripType, from: v.string(), to: v.optional(v.string()), route: v.optional(v.id("tours")) };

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
    const today = localDate(Date.now());
    const bookingFee = (await feeScheduleInForce(ctx, tenant._id, today))?.fees.bookingFee ?? (await operationsVersionInForce(ctx, tenant._id, today))?.settings.fees.bookingFee ?? null;
    return {
      vehicle, from: start.name,
      /** Kadao's own fee on top of the fare (null until fees are set). */
      bookingFee,
      /** Day-ride prices, for the suggested routes. */
      halfDay: rates.halfDay.price, wholeDay: rates.wholeDay.price,
      prices: places.filter((place) => place.id !== terminalPlace && place.location)
        .map((place) => ({ id: place.id, name: place.name, kind: place.kind, fare: oneWayFare(rates, roadKm(start.location!, place.location!, card.roadFactor)) })),
    };
  },
});
