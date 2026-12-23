import { ConvexError } from "convex/values";

import type { Id } from "../_generated/dataModel";

type InTown = { tenantId: Id<"tenants"> };

/** The record exists and belongs to the same town (tenant) as the person asking. Every other town's data is invisible. */
export const inTown = <D extends InTown>(doc: D | null | undefined, me: InTown): doc is D => !!doc && doc.tenantId === me.tenantId;

/** Like `inTown`, but refuses with `code` (a "not found" code: another town's record looks the same as no record). */
export function requireInTown<D extends InTown>(doc: D | null | undefined, me: InTown, code: string): asserts doc is D {
  if (!inTown(doc, me)) throw new ConvexError({ code });
}

/** Staff never decide about themselves: their own license, permit, listing, a complaint or a review about them (2026-12-24). */
export function requireNotAboutMe(me: { _id: Id<"profiles"> }, ...people: (Id<"profiles"> | null | undefined)[]) {
  if (people.includes(me._id)) throw new ConvexError({ code: "own_record" });
}

/** Nobody books their own tour, stay or restaurant: they would rate themselves afterwards (2026-12-24). */
export function requireNotMyListing(me: { _id: Id<"profiles"> }, ownerId: Id<"profiles"> | null) {
  if (ownerId === me._id) throw new ConvexError({ code: "own_listing" });
}
