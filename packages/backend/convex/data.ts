import { cleanContact } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";

/**
 * Super admin data console. Every tenant table can be browsed (search, filter, sort, export);
 * sensitive fields are masked and each reveal is written to the audit log.
 *
 * Only reference data with no money, fairness or trip rules attached can be created, edited or
 * deleted here. Everything else is read-only: changes go through the admin actions that enforce
 * the rules (fares, drivers, guides, reports…), and the ledger, payments and audit log are never
 * edited at all.
 */

// ───────────────────────── table catalogue ─────────────────────────

type FieldType = "string" | "text" | "nullableString" | "optionalString" | "number" | "optionalNumber" | "integer" | "money" | "nullableMoney" | "boolean" | "time" | "stringList" | "enum" | "ref";

interface FieldSpec {
  name: string;
  label: string;
  type: FieldType;
  options?: readonly string[];
  /** For `ref`: the table the id must belong to (same tenant). */
  ref?: "resorts" | "profiles";
  /** Set when the row is created, never changed afterwards (other data points at it). */
  createOnly?: boolean;
  min?: number;
  max?: number;
}

interface TableSpec {
  label: string;
  group: "Places" | "People" | "Trips" | "Feedback & safety" | "Money" | "Rules & records";
  description: string;
  /** Admin page where this data is changed through its rules (read-only tables). */
  manageAt?: string;
  /** Fields shown as hidden until revealed; never searchable, filterable or sortable. */
  masked?: readonly string[];
  /** Present only for editable reference tables. */
  fields?: readonly FieldSpec[];
  /** Values a new row starts with that are not entered in the form. */
  defaults?: Record<string, unknown>;
}

const TEXT = { max: 2000 };

const TABLES = {
  destinations: {
    label: "Destinations", group: "Places", description: "Places tourists can book a ride to. Ride prices come from the Ride prices page and the pin.",
    fields: [
      { name: "slug", label: "Slug", type: "string", createOnly: true },
      { name: "name", label: "Name", type: "string" },
      { name: "tagline", label: "Tagline", type: "string" },
      { name: "description", label: "Description", type: "text", ...TEXT },
      { name: "category", label: "Category", type: "enum", options: ["beach", "falls", "landmark", "cave", "town"] },
      { name: "photoKey", label: "Photo key (mobile app)", type: "string" },
      { name: "entryFee", label: "Entry fee", type: "nullableMoney" },
      { name: "openHours", label: "Open hours", type: "string" },
      { name: "featured", label: "Featured", type: "boolean" },
      { name: "lat", label: "Latitude", type: "number", min: -90, max: 90 },
      { name: "lng", label: "Longitude", type: "number", min: -180, max: 180 },
      { name: "boatFare", label: "Boat price (blank = no boat)", type: "nullableMoney" },
      { name: "boatLanding", label: "Boat landing", type: "optionalString" },
      { name: "boatLandingLat", label: "Boat landing latitude", type: "optionalNumber", min: -90, max: 90 },
      { name: "boatLandingLng", label: "Boat landing longitude", type: "optionalNumber", min: -180, max: 180 },
    ],
    defaults: { rating: 0, reviewCount: 0 },
  },
  terminals: {
    label: "Terminals", group: "Places", description: "Terminals (driver bases) where drivers queue.",
    fields: [
      { name: "name", label: "Name", type: "string" },
      { name: "code", label: "Code", type: "string" },
    ],
  },
  tours: {
    label: "Tours", group: "Places", description: "Tour packages. Booked tours keep the price they were quoted.",
    fields: [
      { name: "name", label: "Name", type: "string" },
      { name: "tag", label: "Tag", type: "nullableString" },
      { name: "durationHours", label: "Duration (hours)", type: "number", min: 0.5, max: 24 },
      { name: "stops", label: "Stops", type: "stringList" },
      { name: "price", label: "Price", type: "money" },
      { name: "cutoffTime", label: "Cutoff time", type: "time" },
      { name: "returnFee", label: "Return fee", type: "money" },
      { name: "boatFare", label: "Boat price (blank = no boat)", type: "nullableMoney" },
      { name: "boatLanding", label: "Boat landing", type: "optionalString" },
      { name: "boatLandingLat", label: "Boat landing latitude", type: "optionalNumber", min: -90, max: 90 },
      { name: "boatLandingLng", label: "Boat landing longitude", type: "optionalNumber", min: -180, max: 180 },
    ],
  },
  resorts: {
    label: "Resorts", group: "Places", description: "Resort listings. Permits are set on the Resorts page.", manageAt: "/admin/resorts", masked: ["payoutAccount"],
    fields: [
      { name: "name", label: "Name", type: "string" },
      { name: "description", label: "Description", type: "text", ...TEXT },
      { name: "fareDestinationSlug", label: "Fare destination slug", type: "optionalString" },
      { name: "facebookUrl", label: "Facebook page (free listing)", type: "optionalString" },
      { name: "instagramUrl", label: "Instagram (free listing)", type: "optionalString" },
      { name: "websiteUrl", label: "Website (free listing)", type: "optionalString" },
      { name: "contactPhone", label: "Phone (free listing)", type: "optionalString" },
      { name: "businessEmail", label: "Email for inquiries (free listing, private)", type: "optionalString" },
    ],
    defaults: { ownerId: null, rating: 0, ratingCount: 0, permit: null },
  },
  rooms: {
    label: "Rooms", group: "Places", description: "Room types offered by resorts.",
    fields: [
      { name: "resortId", label: "Resort", type: "ref", ref: "resorts", createOnly: true },
      { name: "name", label: "Name", type: "string" },
      { name: "nightlyRate", label: "Nightly rate", type: "money" },
      { name: "capacity", label: "Capacity", type: "integer", min: 1, max: 50 },
    ],
  },
  profiles: { label: "Accounts", group: "People", description: "Everyone with a Kadao account. Change, suspend or invite people on the Users page.", manageAt: "/admin/users", masked: ["phone", "birthday", "address", "emergencyContact", "photoId", "alertEmail", "alertEmailCheck"] },
  drivers: { label: "Drivers", group: "People", description: "Independent drivers under contract with Kadao.", manageAt: "/admin/drivers", masked: ["photoId", "payoutAccount", "licenseNo", "registrationNo"] },
  guides: { label: "Guides", group: "People", description: "Local tour guides.", manageAt: "/admin/guides" },
  notifications: {
    label: "Notifications", group: "People", description: "Messages shown in an account's inbox.",
    fields: [
      { name: "profileId", label: "Account", type: "ref", ref: "profiles", createOnly: true },
      { name: "type", label: "Type", type: "enum", options: ["booking", "promotion", "system"] },
      { name: "title", label: "Title", type: "string" },
      { name: "body", label: "Message", type: "text", ...TEXT },
      { name: "read", label: "Read", type: "boolean" },
    ],
    defaults: { bookingId: null },
  },
  bookings: { label: "Bookings", group: "Trips", description: "Rides and tours.", masked: ["tripCode", "qrSecret", "pickup"] },
  offers: { label: "Offers", group: "Trips", description: "Booking offers sent to drivers in rotation." },
  tripEvents: { label: "Trip events", group: "Trips", description: "Events recorded during trips." },
  queues: { label: "Queues", group: "Trips", description: "Driver lines at each terminal. Changed only by check-in and dispatch." },
  resortBookings: { label: "Resort bookings", group: "Trips", description: "Stay requests and inquiries.", masked: ["message"] },
  guideBookings: { label: "Guide bookings", group: "Trips", description: "Requests for guided tours." },
  checkIns: { label: "Check-in QR passes", group: "Trips", description: "The tourist's QR for a stay, food order or tour, and when the partner scanned it.", masked: ["token"] },
  guideDays: { label: "Guide days", group: "Trips", description: "Days guides marked available." },
  restaurants: {
    label: "Restaurants", group: "Places", description: "Restaurant listings. A new one has no owner (a free listing) and is approved on the Restaurants page.", manageAt: "/admin/restaurants", masked: ["payoutAccount"],
    fields: [
      { name: "name", label: "Name", type: "string", max: 80 },
      { name: "description", label: "Description", type: "text", max: 600 },
      { name: "cuisine", label: "Cuisine", type: "string", max: 60 },
      { name: "address", label: "Address", type: "string", max: 160 },
      { name: "openingHours", label: "Opening hours", type: "string", max: 120 },
      { name: "phone", label: "Phone", type: "nullableString" },
      { name: "facebookUrl", label: "Facebook page (free listing)", type: "optionalString" },
      { name: "instagramUrl", label: "Instagram (free listing)", type: "optionalString" },
      { name: "websiteUrl", label: "Website (free listing)", type: "optionalString" },
      { name: "businessEmail", label: "Email for inquiries (free listing, private)", type: "optionalString" },
    ],
    defaults: { ownerId: null, status: "pending", acceptsPreorders: false },
  },
  menuItems: { label: "Menu items", group: "Trips", description: "Dishes on restaurant menus. Owners edit them in their console." },
  restaurantRiders: { label: "Restaurant riders", group: "People", description: "Restaurants' own delivery riders.", masked: ["phone", "photoId"] },
  restaurantOrders: { label: "Restaurant orders", group: "Trips", description: "Meal pre-orders. Changed only by the order flow.", masked: ["deliveryAddress", "deliveryPin", "riderToken", "riderLocation", "note"] },
  favorites: { label: "Favorites", group: "People", description: "Stays, restaurants, dishes, tours and guides tourists saved." },
  rideRequests: { label: "Saved rides", group: "Trips", description: "Rides tourists saved while none could be booked. Kadao reminds them when rides open." },
  restaurantEvents: { label: "Event inquiries", group: "Trips", description: "Requests to book a restaurant's event place.", masked: ["message"] },
  reviews: { label: "Driver reviews", group: "Feedback & safety", description: "Tourist ratings of completed trips." },
  guideReviews: { label: "Guide reviews", group: "Feedback & safety", description: "Tourist ratings of guided tours." },
  reports: { label: "Reports", group: "Feedback & safety", description: "Incident and dispute reports.", manageAt: "/admin/incidents", masked: ["photoIds"] },
  bugReports: { label: "Bug reports", group: "Feedback & safety", description: "Problems testers found in Kadao. Deleted 180 days after they are closed.", manageAt: "/admin/bug-reports", masked: ["photoIds"] },
  sosEvents: { label: "SOS events", group: "Feedback & safety", description: "SOS presses. Locations are removed after 30 days.", masked: ["lat", "lng"] },
  payments: { label: "Payments", group: "Money", description: "Booking-fee payments. Never edited.", masked: ["reference"] },
  gatewayCharges: { label: "Gateway charges", group: "Money", description: "Split payments for stays and restaurant orders. Never edited.", masked: ["reference"] },
  roomClosures: { label: "Room closures", group: "Places", description: "Nights a resort owner took room units off sale (maintenance, private use).", manageAt: "/resort/calendar" },
  stayRefundRequests: { label: "Stay refund requests", group: "Money", description: "Guests asking for a paid stay deposit back; the admin decides.", manageAt: "/admin/refunds", masked: ["reason"] },
  partnerApplications: { label: "Partner applications", group: "People", description: "People who asked to be a driver, guide, resort or restaurant.", manageAt: "/admin/applications", masked: ["values", "files"] },
  refundTransfers: { label: "Refunds to send back", group: "Money", description: "QR payments staff send back to the customer's GCash or Maya.", manageAt: "/admin/refunds", masked: ["paidReference", "reference"] },
  ledgerEntries: { label: "Credit ledger", group: "Money", description: "Append-only credit ledger. Never edited." },
  settingsVersions: { label: "Settings versions", group: "Rules & records", description: "Versioned fees and queue rules.", manageAt: "/admin/settings" },
  fareTables: { label: "Fare tables", group: "Rules & records", description: "Older TODA fare tables (rides now use the Ride prices page). Read only." },
  tenants: { label: "Town", group: "Rules & records", description: "This town's settings and emergency numbers." },
  auditLog: { label: "Activity log", group: "Rules & records", description: "Append-only record of admin and system actions.", manageAt: "/admin/activity" },
} as const satisfies Partial<Record<TableNames, TableSpec>>;

type DataTable = keyof typeof TABLES;
type EditableTable = { [K in DataTable]: (typeof TABLES)[K] extends { fields: readonly FieldSpec[] } ? K : never }[DataTable];

const spec = (table: DataTable): TableSpec => TABLES[table];

function tableArg(name: string): DataTable {
  if (!Object.hasOwn(TABLES, name)) throw new ConvexError({ code: "unknown_table" });
  return name as DataTable;
}

function editableTable(name: string): EditableTable {
  const table = tableArg(name);
  if (!spec(table).fields) throw new ConvexError({ code: "table_read_only" });
  return table as EditableTable;
}

// ───────────────────────── reading ─────────────────────────

/** Rows one browse reads at most; older rows are reported as `truncated`. */
const SCAN_CAP = 2000;

type Row = Record<string, unknown> & { _id: string; _creationTime: number };

/** Newest rows of a table for this tenant. The table name was checked against TABLES. */
async function scan(ctx: QueryCtx, table: DataTable, tenantId: Id<"tenants">): Promise<{ rows: Row[]; truncated: boolean }> {
  if (table === "tenants") {
    const tenant = await ctx.db.get("tenants", tenantId);
    return { rows: tenant ? [tenant as unknown as Row] : [], truncated: false };
  }
  // Every other catalogued table has a `tenantId` field; the cast only widens the row type.
  const docs = await ctx.db
    .query(table as "tours")
    .order("desc")
    .filter((q) => q.eq(q.field("tenantId"), tenantId))
    .take(SCAN_CAP + 1);
  return { rows: docs.slice(0, SCAN_CAP) as unknown as Row[], truncated: docs.length > SCAN_CAP };
}

async function getRow(ctx: QueryCtx, table: DataTable, id: string, tenantId: Id<"tenants">): Promise<Row> {
  const docId = ctx.db.normalizeId(table, id);
  const doc = docId ? ((await ctx.db.get(docId)) as Row | null) : null;
  const owner = doc ? (table === "tenants" ? doc._id : doc.tenantId) : null;
  if (!doc || owner !== tenantId) throw new ConvexError({ code: "record_not_found" });
  return doc;
}

function mask(table: DataTable, row: Row) {
  const masked = spec(table).masked ?? [];
  const out: Record<string, unknown> = { ...row };
  const hidden: string[] = [];
  for (const f of masked) {
    if (row[f] !== undefined && row[f] !== null && !(Array.isArray(row[f]) && (row[f] as unknown[]).length === 0)) {
      out[f] = null;
      hidden.push(f);
    }
  }
  return { ...out, _hidden: hidden } as Row & { _hidden: string[] };
}

const text = (value: unknown) => (value === null || value === undefined ? "" : typeof value === "string" ? value : JSON.stringify(value)).toLowerCase();

function assertVisibleField(table: DataTable, field: string) {
  if ((spec(table).masked ?? []).includes(field)) {
    throw new ConvexError({ code: "field_not_searchable", field });
  }
}

function compare(a: unknown, b: unknown) {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return a ? -1 : 1;
  return text(a).localeCompare(text(b));
}

/** The tables a super admin can open, grouped, with how each one can be changed. */
export const tables = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "data:browse");
    return (Object.keys(TABLES) as DataTable[]).map((name) => {
      const s = spec(name);
      return { name, label: s.label, group: s.group, description: s.description, manageAt: s.manageAt ?? null, masked: [...(s.masked ?? [])], fields: s.fields ? s.fields.map((f) => ({ ...f, options: f.options ? [...f.options] : undefined })) : null };
    });
  },
});

/** Reads for names, so a long list or a download stays cheap. The ids after these show as ids. */
const MAX_NAMES = 200;

/** The name behind a stored id: a person, a place or a driver. */
async function linkedName(ctx: QueryCtx, id: string, tenantId: Id<"tenants">): Promise<string | null> {
  const driverId = ctx.db.normalizeId("drivers", id);
  const profileId = driverId ? (await ctx.db.get(driverId))?.profileId : ctx.db.normalizeId("profiles", id);
  const resortId = ctx.db.normalizeId("resorts", id);
  const restaurantId = ctx.db.normalizeId("restaurants", id);
  const named = profileId ? await ctx.db.get(profileId) : resortId ? await ctx.db.get(resortId) : restaurantId ? await ctx.db.get(restaurantId) : null;
  return named && named.tenantId === tenantId ? named.name : null;
}

/**
 * One page of a table: newest first unless sorted, with search across every visible field and an
 * optional "field contains" filter. Reads at most SCAN_CAP rows.
 */
export const browse = query({
  args: {
    table: v.string(),
    search: v.optional(v.string()),
    filter: v.optional(v.object({ field: v.string(), value: v.string() })),
    sort: v.optional(v.object({ field: v.string(), dir: v.union(v.literal("asc"), v.literal("desc")) })),
    page: v.number(),
    pageSize: v.number(),
  },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "data:browse");
    const table = tableArg(args.table);
    if (!Number.isInteger(args.page) || args.page < 0 || !Number.isInteger(args.pageSize) || args.pageSize < 1 || args.pageSize > SCAN_CAP) {
      throw new ConvexError({ code: "invalid_page" });
    }
    const { rows, truncated } = await scan(ctx, table, me.tenantId);
    const masked = new Set<string>(spec(table).masked ?? []);
    const visible = (row: Row) => Object.entries(row).filter(([k]) => !masked.has(k));

    let matched = rows;
    const search = args.search?.trim().toLowerCase();
    if (search) matched = matched.filter((row) => visible(row).some(([, value]) => text(value).includes(search)));
    if (args.filter && args.filter.value.trim() !== "") {
      const { field } = args.filter;
      assertVisibleField(table, field);
      const value = args.filter.value.trim().toLowerCase();
      matched = matched.filter((row) => text(row[field]).includes(value));
    }
    if (args.sort) {
      const { field, dir } = args.sort;
      assertVisibleField(table, field);
      matched = [...matched].sort((a, b) => (dir === "asc" ? 1 : -1) * compare(a[field], b[field]));
    }

    const columns = new Set<string>(["_id"]);
    for (const row of rows) for (const key of Object.keys(row)) if (key !== "_creationTime") columns.add(key);
    columns.add("_creationTime");

    const start = args.page * args.pageSize;
    const pageRows = matched.slice(start, start + args.pageSize);
    const ids = new Set(pageRows.flatMap((row) => visible(row).flatMap(([key, value]) => (/Id$/.test(key) && key !== "tenantId" && typeof value === "string" ? [value] : []))));
    const names: Record<string, string> = {};
    for (const id of [...ids].slice(0, MAX_NAMES)) {
      const name = await linkedName(ctx, id, me.tenantId);
      if (name) names[id] = name;
    }
    return {
      names,
      columns: [...columns],
      rows: pageRows.map((row) => mask(table, row)),
      total: matched.length,
      scanned: rows.length,
      truncated,
    };
  },
});

/** One record, masked, with the names behind the account and resort ids it points to. */
export const record = query({
  args: { table: v.string(), id: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "data:browse");
    const table = tableArg(args.table);
    const row = await getRow(ctx, table, args.id, me.tenantId);
    const names: Record<string, string> = {};
    for (const [key, value] of Object.entries(row)) {
      if (typeof value !== "string" || key === "_id" || (spec(table).masked ?? []).includes(key)) continue;
      const name = await linkedName(ctx, value, me.tenantId);
      if (name) names[key] = name;
    }
    return { row: mask(table, row), names };
  },
});

/** Show one hidden field. Logged, because it exposes personal or secret data. */
export const reveal = mutation({
  args: { table: v.string(), id: v.string(), field: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "data:browse");
    const table = tableArg(args.table);
    if (!(spec(table).masked ?? []).includes(args.field)) throw new ConvexError({ code: "field_not_hidden" });
    const row = await getRow(ctx, table, args.id, me.tenantId);
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "data.reveal", entity: table, entityId: row._id, detail: args.field });
    return { value: row[args.field] ?? null };
  },
});

// ───────────────────────── writing reference data ─────────────────────────

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_MONEY = 100_000_000; // ₱1,000,000 in centavos

function invalid(field: string, reason: string): never {
  throw new ConvexError({ code: "invalid_value", field, reason });
}

async function cleanValue(ctx: QueryCtx, tenantId: Id<"tenants">, f: FieldSpec, raw: unknown): Promise<unknown> {
  const str = (max: number) => {
    if (typeof raw !== "string") invalid(f.name, "text expected");
    const s = raw.trim();
    if (s.length === 0) invalid(f.name, "required");
    if (s.length > max) invalid(f.name, `at most ${max} characters`);
    return s;
  };
  const num = () => {
    if (typeof raw !== "number" || !Number.isFinite(raw)) invalid(f.name, "number expected");
    if (f.min !== undefined && raw < f.min) invalid(f.name, `at least ${f.min}`);
    if (f.max !== undefined && raw > f.max) invalid(f.name, `at most ${f.max}`);
    return raw;
  };
  const money = (n: unknown) => {
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > MAX_MONEY) invalid(f.name, "whole centavos from 0");
    return n;
  };
  switch (f.type) {
    case "string": return str(f.max ?? 200);
    case "text": return str(f.max ?? 2000);
    case "nullableString": return raw === null || (typeof raw === "string" && raw.trim() === "") ? null : str(200);
    case "optionalString": return raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === "") ? undefined : str(200);
    case "number": return num();
    case "optionalNumber": return raw === null || raw === undefined ? undefined : num();
    case "integer": {
      const n = num();
      if (!Number.isInteger(n)) invalid(f.name, "whole number expected");
      return n;
    }
    case "money": return money(raw);
    case "nullableMoney": return raw === null || raw === undefined ? null : money(raw);
    case "boolean":
      if (typeof raw !== "boolean") invalid(f.name, "yes or no expected");
      return raw;
    case "time": {
      const s = str(5);
      if (!TIME.test(s)) invalid(f.name, "HH:MM expected");
      return s;
    }
    case "enum":
      if (typeof raw !== "string" || !f.options?.includes(raw)) invalid(f.name, "choose one of the options");
      return raw;
    case "stringList": {
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) invalid(f.name, "1 to 20 items");
      return raw.map((item) => {
        if (typeof item !== "string" || item.trim() === "" || item.length > 200) invalid(f.name, "each item must be text");
        return item.trim();
      });
    }
    case "ref": {
      const id = typeof raw === "string" && f.ref ? ctx.db.normalizeId(f.ref, raw) : null;
      const doc = id ? await ctx.db.get(id) : null;
      if (!doc || doc.tenantId !== tenantId) invalid(f.name, "not found");
      return doc._id;
    }
  }
}

/** Rules beyond one field's type (unique slugs, existing fare destinations, complete boat details). */
async function checkRow(ctx: QueryCtx, table: EditableTable, tenantId: Id<"tenants">, values: Record<string, unknown>, selfId: string | null) {
  if (table === "destinations" || table === "tours") {
    // A boat label needs all four parts (boatOffer); half of one would silently hide the boat.
    const parts = [values.boatFare, values.boatLanding, values.boatLandingLat, values.boatLandingLng];
    const set = parts.filter((p) => p !== null && p !== undefined && p !== 0).length;
    if (set > 0 && set < 4) invalid("boatFare", "set the boat price, landing, latitude and longitude together, or clear them all");
  }
  if (table === "destinations" && typeof values.slug === "string") {
    if (!SLUG.test(values.slug) || values.slug.length > 40) invalid("slug", "lowercase letters, numbers and dashes");
    const same = await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenantId).eq("slug", values.slug as string)).first();
    if (same && same._id !== selfId) invalid("slug", "already used");
  }
  if (table === "resorts" || table === "restaurants") {
    // Free-listing contacts: only links Kadao will send tourists to (the public page drops any other).
    // A free restaurant's phone is its contact link too; an owner's own phone keeps the owner form's rules.
    const phoneField = table === "restaurants" ? (values.ownerId ? null : "phone") : "contactPhone";
    const fields = [["facebookUrl", "facebook"], ["instagramUrl", "instagram"], ["websiteUrl", "website"], ...(phoneField ? [[phoneField, "phone"]] : [])] as const;
    for (const [field, channel] of fields as readonly (readonly [string, "facebook" | "instagram" | "website" | "phone"])[]) {
      const value = values[field];
      if (typeof value === "string" && value.trim() && !cleanContact(channel, value)) {
        invalid(field, channel === "phone" ? "a Philippine number such as 0917 123 4567" : channel === "website" ? "an https web address" : `a ${channel === "facebook" ? "facebook.com or m.me" : "instagram.com"} page link`);
      }
    }
  }
  if ((table === "resorts" || table === "restaurants") && typeof values.businessEmail === "string" && values.businessEmail.trim()
    && (values.businessEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.businessEmail.trim()))) {
    invalid("businessEmail", "an email address such as hello@example.com");
  }
  if (table === "resorts" && typeof values.fareDestinationSlug === "string") {
    const dest = await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenantId).eq("slug", values.fareDestinationSlug as string)).first();
    if (!dest) invalid("fareDestinationSlug", "no destination with this slug");
  }
}

const AUDIT_DETAIL_MAX = 4000;
const detail = (value: unknown) => {
  const s = JSON.stringify(value);
  return s.length > AUDIT_DETAIL_MAX ? `${s.slice(0, AUDIT_DETAIL_MAX - 1)}…` : s;
};

/** Add a reference-data row. Only the table's form fields are accepted. */
export const create = mutation({
  args: { table: v.string(), values: v.record(v.string(), v.any()) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "data:edit");
    const table = editableTable(args.table);
    const s = spec(table);
    const row: Record<string, unknown> = { ...s.defaults, tenantId: me.tenantId };
    for (const key of Object.keys(args.values)) if (!s.fields!.some((f) => f.name === key)) invalid(key, "not editable");
    for (const f of s.fields!) {
      const value = await cleanValue(ctx, me.tenantId, f, args.values[f.name]);
      if (value !== undefined) row[f.name] = value;
    }
    await checkRow(ctx, table, me.tenantId, row, null);
    // The schema validates the full document on insert as a last line of defence.
    const id = await ctx.db.insert(table, row as never);
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "data.create", entity: table, entityId: id, detail: detail(args.values) });
    return id;
  },
});

/** Change some fields of a reference-data row. Records before and after in the activity log. */
export const update = mutation({
  args: { table: v.string(), id: v.string(), values: v.record(v.string(), v.any()) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "data:edit");
    const table = editableTable(args.table);
    const before = await getRow(ctx, table, args.id, me.tenantId);
    const fields = spec(table).fields!;
    const patch: Record<string, unknown> = {};
    const changes: Record<string, { before: unknown; after: unknown }> = {};
    for (const [key, raw] of Object.entries(args.values)) {
      const f = fields.find((x) => x.name === key);
      if (!f || f.createOnly) invalid(key, "not editable");
      const value = await cleanValue(ctx, me.tenantId, f, raw);
      if (JSON.stringify(value) !== JSON.stringify(before[key])) {
        patch[key] = value;
        changes[key] = { before: before[key] ?? null, after: value ?? null };
      }
    }
    if (Object.keys(patch).length === 0) return { changed: 0 };
    await checkRow(ctx, table, me.tenantId, { ...before, ...patch }, before._id);
    await ctx.db.patch(before._id as Id<EditableTable>, patch as never);
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "data.update", entity: table, entityId: before._id, detail: detail(changes) });
    return { changed: Object.keys(patch).length };
  },
});

/** What still points at a row; a row that is in use is not deleted. */
async function usedBy(ctx: QueryCtx, table: EditableTable, row: Row, tenantId: Id<"tenants">): Promise<string | null> {
  const tenantBookings = () => ctx.db.query("bookings").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId));
  switch (table) {
    case "destinations": {
      const slug = row.slug as string;
      for await (const t of ctx.db.query("fareTables").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenantId))) {
        if (t.entries.some((e) => e.destinationSlug === slug)) return "fare tables";
      }
      const resort = await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).filter((q) => q.eq(q.field("fareDestinationSlug"), slug)).first();
      if (resort) return "resorts";
      return (await tenantBookings().filter((q) => q.eq(q.field("destinationSlug"), slug)).first()) ? "bookings" : null;
    }
    case "terminals": {
      const id = row._id as Id<"terminals">;
      if (await ctx.db.query("queues").withIndex("by_terminalId_and_rotation", (q) => q.eq("terminalId", id)).first()) return "queues";
      return (await ctx.db.query("bookings").withIndex("by_terminalId_and_status_and_pickupAt", (q) => q.eq("terminalId", id)).first()) ? "bookings" : null;
    }
    case "tours":
      return (await tenantBookings().filter((q) => q.eq(q.field("tourId"), row._id)).first()) ? "bookings" : null;
    case "resorts": {
      const id = row._id as Id<"resorts">;
      if (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", id)).first()) return "rooms";
      if (await ctx.db.query("resortBookings").withIndex("by_resortId_and_status", (q) => q.eq("resortId", id)).first()) return "resort bookings";
      return (await tenantBookings().filter((q) => q.eq(q.field("requestedByResortId"), id)).first()) ? "pick-up bookings" : null;
    }
    case "rooms": {
      const resortId = row.resortId as Id<"resorts">;
      const booked = await ctx.db.query("resortBookings").withIndex("by_resortId_and_status", (q) => q.eq("resortId", resortId)).filter((q) => q.eq(q.field("roomId"), row._id)).first();
      return booked ? "resort bookings" : null;
    }
    case "restaurants": {
      const id = row._id as Id<"restaurants">;
      if (row.ownerId) return "an owner account";
      if (await ctx.db.query("menuItems").withIndex("by_restaurantId", (q) => q.eq("restaurantId", id)).first()) return "menu items";
      if (await ctx.db.query("restaurantOrders").withIndex("by_restaurantId", (q) => q.eq("restaurantId", id)).first()) return "orders";
      if (await ctx.db.query("restaurantEvents").withIndex("by_restaurantId", (q) => q.eq("restaurantId", id)).first()) return "event inquiries";
      if (await ctx.db.query("restaurantRiders").withIndex("by_restaurantId", (q) => q.eq("restaurantId", id)).first()) return "riders";
      return (await ctx.db.query("restaurantClaims").withIndex("by_restaurantId", (q) => q.eq("restaurantId", id)).first()) ? "refund claims" : null;
    }
    case "notifications":
      return null;
  }
}

/** Delete a reference-data row that nothing uses. The deleted values are kept in the activity log. */
export const remove = mutation({
  args: { table: v.string(), id: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "data:edit");
    const table = editableTable(args.table);
    const row = await getRow(ctx, table, args.id, me.tenantId);
    const user = await usedBy(ctx, table, row, me.tenantId);
    if (user) throw new ConvexError({ code: "record_in_use", usedBy: user });
    await ctx.db.delete(row._id as Id<EditableTable>);
    const { _id, _creationTime, tenantId, ...values } = row;
    void _creationTime;
    void tenantId;
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "data.delete", entity: table, entityId: _id, detail: detail(values) });
    return null;
  },
});

// ───────────────────────── granting the role ─────────────────────────

/**
 * Give an existing account the super admin role. Server-only: run it from the Convex dashboard or
 * `npx convex run data:grantSuperAdmin '{"username":"…"}'`. No app screen can grant this role.
 */
export const grantSuperAdmin = internalMutation({
  args: { username: v.string() },
  handler: async (ctx: MutationCtx, args) => {
    const profile: Doc<"profiles"> | null = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", args.username)).unique();
    if (!profile) throw new ConvexError({ code: "profile_missing" });
    if (profile.roles.includes("super_admin")) return { granted: false };
    await ctx.db.patch("profiles", profile._id, { roles: [...profile.roles, "super_admin"] });
    await audit(ctx, { tenantId: profile.tenantId, actorId: null, action: "role.grant", entity: "profiles", entityId: profile._id, detail: "super_admin" });
    return { granted: true };
  },
});
