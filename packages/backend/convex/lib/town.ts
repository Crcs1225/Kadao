import { ConvexError } from "convex/values";

import type { Id } from "../_generated/dataModel";

type InTown = { tenantId: Id<"tenants"> };

/** The record exists and belongs to the same town (tenant) as the person asking. Every other town's data is invisible. */
export const inTown = <D extends InTown>(doc: D | null | undefined, me: InTown): doc is D => !!doc && doc.tenantId === me.tenantId;

/** Like `inTown`, but refuses with `code` (a "not found" code: another town's record looks the same as no record). */
export function requireInTown<D extends InTown>(doc: D | null | undefined, me: InTown, code: string): asserts doc is D {
  if (!inTown(doc, me)) throw new ConvexError({ code });
}
