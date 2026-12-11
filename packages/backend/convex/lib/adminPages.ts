import type { PaginationOptions } from "convex/server";
import { ConvexError, v } from "convex/values";

/** Shared by the admin pages (adminDrivers, adminPartners, adminReports): statuses, page sizes and search. */
export const verificationStatus = v.union(v.literal("pending"), v.literal("approved"), v.literal("suspended"), v.literal("rejected"));
export const reportStatus = v.union(v.literal("open"), v.literal("resolved"));
export const pageOptions = (options: PaginationOptions): PaginationOptions => ({
  ...options,
  numItems: Number.isSafeInteger(options.numItems) ? Math.max(1, Math.min(options.numItems, 50)) : 10,
  maximumRowsRead: 100,
  maximumBytesRead: 1024 * 1024,
});
export const matches = (search: string | undefined, ...values: (string | null)[]) => {
  const needle = search?.trim().toLowerCase();
  return !needle || values.some((value) => value?.toLowerCase().includes(needle));
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar date ("YYYY-MM-DD"), or invalid_date. */
export function assertDate(d: string) {
  if (!DATE.test(d) || Number.isNaN(Date.parse(d))) throw new ConvexError({ code: "invalid_date" });
}
