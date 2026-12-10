import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/** The photo passengers see: one set on the driver record, else the driver's own profile photo. */
export async function driverPhotoUrl(ctx: QueryCtx, driver: Pick<Doc<"drivers">, "photoId" | "profileId">) {
  const id = driver.photoId ?? (await ctx.db.get("profiles", driver.profileId))?.photoId;
  return id ? await ctx.storage.getUrl(id) : null;
}
