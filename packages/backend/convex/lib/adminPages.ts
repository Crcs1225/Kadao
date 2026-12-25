import type { OrderedQuery, PaginationOptions } from "convex/server";
import { ConvexError, v } from "convex/values";

import type { DataModel, Doc, TableNames } from "../_generated/dataModel";

/** Shared by the admin pages: statuses, page sizes and search. */
export const verificationStatus = v.union(v.literal("pending"), v.literal("approved"), v.literal("suspended"), v.literal("rejected"));
export const reportStatus = v.union(v.literal("open"), v.literal("resolved"));
export const pageOptions = (options: PaginationOptions): PaginationOptions => ({
  ...options,
  numItems: Number.isSafeInteger(options.numItems) ? Math.max(1, Math.min(options.numItems, 50)) : 10,
  maximumRowsRead: 100,
  maximumBytesRead: 1024 * 1024,
});
export const matches = (search: string | undefined, ...values: (string | null | undefined)[]) => {
  const needle = search?.slice(0, 160).trim().toLowerCase();
  return !needle || values.some((value) => value?.toLowerCase().includes(needle));
};

/** Records one search request reads. Each may need a few more reads for its names, and Convex allows 4,096 per query. */
const SEARCH_READ = 250;

/**
 * One page of an admin list that can be searched (ADR 0010). A plain list reads a normal page. A narrowed
 * one reads a big stretch at a time, because filtering ten records at once hid every match further down.
 * It returns all matches of that stretch; `isDone` is false until the whole list was read, so no match
 * is out of reach however long the list is.
 */
export async function adminListPage<T extends TableNames, Row>(list: OrderedQuery<DataModel[T]>, options: PaginationOptions, how: {
  /** Whether `keep` can leave rows out: a search text, or a filter the index does not do. */
  narrowed: boolean;
  rows: (docs: Doc<T>[]) => Promise<Row[]>;
  keep: (row: Row) => boolean;
}) {
  const result = await list.paginate({
    ...pageOptions(options),
    ...(how.narrowed ? { numItems: SEARCH_READ } : {}),
    // Only matters for lists the database itself filters (activity, sales): how far one request looks.
    maximumRowsRead: 4000, maximumBytesRead: 4 * 1024 * 1024,
  });
  const rows = await how.rows(result.page as Doc<T>[]);
  return { ...result, page: how.narrowed ? rows.filter(how.keep) : rows };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar date ("YYYY-MM-DD"), or invalid_date. */
export function assertDate(d: string) {
  if (!DATE.test(d) || Number.isNaN(Date.parse(d))) throw new ConvexError({ code: "invalid_date" });
}
