


/** Cell padding used by the admin directory tables (roomier on wider screens). */
export const ADMIN_PADDING = "[&_td]:px-4 [&_td]:py-4 [&_td:first-child]:pl-5 [&_td:last-child]:pr-5 [&_th]:px-4 [&_th]:py-4 [&_th:first-child]:pl-5 [&_th:last-child]:pr-5 sm:[&_td:first-child]:pl-8 sm:[&_td:last-child]:pr-8 sm:[&_th:first-child]:pl-8 sm:[&_th:last-child]:pr-8";

/** Status/area filter chips used above admin tables (same look as the driver and report filters). */
export const adminFilterPill = (active: boolean) =>
  `min-h-10 rounded-full px-4 text-sm font-bold transition ${active ? "bg-primary text-white" : "bg-primary-soft text-ink hover:bg-primary/20"}`;

/** Rounded search box and compact rounded controls in an admin table header. */
export const adminSearchInput = "h-10 min-h-10 w-full rounded-full border-0 bg-slate-100 py-2 pr-4 pl-10 text-sm text-ink outline-none focus:ring-2 focus:ring-primary/20";
export const adminControl = "h-10 rounded-full border border-line bg-white px-4 text-sm text-ink outline-none focus:ring-2 focus:ring-primary/20";
