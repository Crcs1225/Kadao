import { guideListable, restaurantListable } from "@kadao/core";

import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/**
 * What a customer may see and book (ADR 0010). Every public page, favorite, shared link and booking asks here, so a
 * listing is never offered on one screen and refused on the next. Whether the town has the service open is separate
 * (lib/tenant.ts).
 */

export type Listing =
  | { kind: "resort"; doc: Doc<"resorts"> }
  | { kind: "restaurant"; doc: Doc<"restaurants"> }
  | { kind: "guide"; doc: Doc<"guides"> };

/** The account that answers this listing's bookings, or null when nobody can: no owner, suspended, or no longer in that role. */
export async function answeringAccount(ctx: QueryCtx, { kind, doc }: Listing): Promise<Doc<"profiles"> | null> {
  const id: Id<"profiles"> | null = kind === "guide" ? doc.profileId : doc.ownerId;
  const account = id ? await ctx.db.get("profiles", id) : null;
  return account && account.tenantId === doc.tenantId && !account.suspended && account.roles.includes(kind) ? account : null;
}

/**
 * Customers can see it. A place stays visible without an account that answers (a free listing, or a suspended owner);
 * a guide is the person, so a suspended guide is not shown.
 */
export async function shownToCustomers(ctx: QueryCtx, listing: Listing): Promise<boolean> {
  if (listing.kind === "resort") return true;
  if (listing.kind === "restaurant") return restaurantListable(listing.doc);
  return listing.doc.visible && guideListable(listing.doc) && (await answeringAccount(ctx, listing)) !== null;
}

/** Customers can book it now: it is shown and someone can answer. What it offers and when is up to each kind of booking. */
export async function takesBookings(ctx: QueryCtx, listing: Listing): Promise<boolean> {
  return (await shownToCustomers(ctx, listing)) && (await answeringAccount(ctx, listing)) !== null;
}
