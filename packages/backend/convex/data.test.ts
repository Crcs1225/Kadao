import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

it("opens the data console only to super admins and the activity log to admins too", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const superAdmin = await signInAs(t, "superadmin");
  const lgu = await signInAs(t, "lgu");

  await expect(admin.query(api.data.tables, {})).rejects.toThrow(/forbidden/);
  await expect(admin.query(api.data.browse, { table: "bookings", page: 0, pageSize: 10 })).rejects.toThrow(/forbidden/);
  await expect(admin.mutation(api.data.create, { table: "terminals", values: { name: "X", code: "X" } })).rejects.toThrow(/forbidden/);
  await expect(lgu.query(api.activity.page, { paginationOpts: { numItems: 10, cursor: null } })).rejects.toThrow(/forbidden/);

  const tables = await superAdmin.query(api.data.tables, {});
  expect(tables.map((x) => x.name)).toEqual(expect.arrayContaining(["bookings", "ledgerEntries", "auditLog", "destinations"]));
  expect(tables.find((x) => x.name === "ledgerEntries")?.fields).toBeNull();
  expect(tables.map((x) => x.name as string)).not.toContain("users");

  await expect(admin.query(api.activity.page, { paginationOpts: { numItems: 10, cursor: null } })).resolves.toBeTruthy();
});

it("browses with search, filter and sort, and never shows or searches hidden fields", async () => {
  const t = await seededBackend();
  const superAdmin = await signInAs(t, "superadmin");

  const drivers = await superAdmin.query(api.data.browse, { table: "drivers", page: 0, pageSize: 5, sort: { field: "plate", dir: "asc" } });
  expect(drivers.total).toBe(16);
  expect(drivers.rows).toHaveLength(5);
  expect(drivers.rows[0]!.plate).toBe("BLN 1001");

  const found = await superAdmin.query(api.data.browse, { table: "drivers", search: "bln 1007", page: 0, pageSize: 10 });
  expect(found.total).toBe(1);
  const filtered = await superAdmin.query(api.data.browse, { table: "drivers", filter: { field: "status", value: "pending" }, page: 0, pageSize: 10 });
  expect(filtered.rows.every((r) => r.status === "pending")).toBe(true);

  const tripCode = await t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").first())!;
    const terminal = (await ctx.db.query("terminals").first())!;
    const tourist = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
    await ctx.db.insert("bookings", {
      tenantId: tenant._id, terminalId: terminal._id, touristId: tourist._id, driverId: null, kind: "ride", status: "cancelled",
      pickup: "Secret Street 9", destinationSlug: "patar", tourId: null, tripCode: "ZXQ-991",
      quote: { fare: 5000, bookingFee: 1000, deposit: 0, total: 6000, driverShare: 5500, platformShare: 500, fareTableVersion: 1, settingsVersion: 1 },
    });
    return "ZXQ-991";
  });
  const bookings = await superAdmin.query(api.data.browse, { table: "bookings", page: 0, pageSize: 50 });
  const row = bookings.rows.find((r) => r._hidden.includes("tripCode"))!;
  expect(row.tripCode).toBeNull();
  expect(row.pickup).toBeNull();
  expect((await superAdmin.query(api.data.browse, { table: "bookings", search: "zxq-991", page: 0, pageSize: 10 })).total).toBe(0);
  await expect(superAdmin.query(api.data.browse, { table: "bookings", filter: { field: "tripCode", value: "Z" }, page: 0, pageSize: 10 })).rejects.toThrow(/field_not_searchable/);
  await expect(superAdmin.query(api.data.browse, { table: "bookings", sort: { field: "pickup", dir: "asc" }, page: 0, pageSize: 10 })).rejects.toThrow(/field_not_searchable/);

  // Revealing a hidden field returns it and leaves a trace in the activity log.
  const shown = await superAdmin.mutation(api.data.reveal, { table: "bookings", id: row._id, field: "tripCode" });
  expect(shown.value).toBe(tripCode);
  await expect(superAdmin.mutation(api.data.reveal, { table: "bookings", id: row._id, field: "status" })).rejects.toThrow(/field_not_hidden/);
  const log = await superAdmin.query(api.activity.page, { paginationOpts: { numItems: 5, cursor: null }, entity: "bookings" });
  expect(log.page[0]).toMatchObject({ action: "data.reveal", entityId: row._id, detail: "tripCode", actor: { kind: "person", name: "Demo Super Admin" } });
});

it("keeps rows of other towns out of reach", async () => {
  const t = await seededBackend();
  const superAdmin = await signInAs(t, "superadmin");
  const otherTerminal = await t.run(async (ctx) => {
    const other = await ctx.db.insert("tenants", { slug: "elsewhere", name: "Elsewhere", timezone: "Asia/Manila", emergencyNumbers: [] });
    return await ctx.db.insert("terminals", { tenantId: other, name: "Other Terminal", code: "OTH" });
  });
  const terminals = await superAdmin.query(api.data.browse, { table: "terminals", page: 0, pageSize: 50 });
  expect(terminals.rows.map((r) => r._id)).not.toContain(otherTerminal);
  expect((await superAdmin.query(api.data.browse, { table: "tenants", page: 0, pageSize: 50 })).total).toBe(1);
  await expect(superAdmin.query(api.data.record, { table: "terminals", id: otherTerminal })).rejects.toThrow(/record_not_found/);
  await expect(superAdmin.mutation(api.data.update, { table: "terminals", id: otherTerminal, values: { name: "Mine" } })).rejects.toThrow(/record_not_found/);
  await expect(superAdmin.mutation(api.data.remove, { table: "terminals", id: otherTerminal })).rejects.toThrow(/record_not_found/);
});

it("edits only reference data, validates values and logs before and after", async () => {
  const t = await seededBackend();
  const superAdmin = await signInAs(t, "superadmin");

  for (const table of ["ledgerEntries", "payments", "auditLog", "bookings", "fareTables", "drivers"]) {
    await expect(superAdmin.mutation(api.data.create, { table, values: {} })).rejects.toThrow(/table_read_only/);
  }
  await expect(superAdmin.mutation(api.data.create, { table: "users", values: {} })).rejects.toThrow(/unknown_table/);

  const tour = { name: "Sunset loop", tag: null, durationHours: 3, stops: ["Patar Beach", "Lighthouse"], price: 120000, cutoffTime: "17:00", returnFee: 5000 };
  await expect(superAdmin.mutation(api.data.create, { table: "tours", values: { ...tour, price: 12.5 } })).rejects.toThrow(/invalid_value/);
  await expect(superAdmin.mutation(api.data.create, { table: "tours", values: { ...tour, cutoffTime: "5pm" } })).rejects.toThrow(/invalid_value/);
  await expect(superAdmin.mutation(api.data.create, { table: "tours", values: { ...tour, tenantId: "x" } })).rejects.toThrow(/not editable/);
  const tourId = (await superAdmin.mutation(api.data.create, { table: "tours", values: tour })) as Id<"tours">;

  expect(await superAdmin.mutation(api.data.update, { table: "tours", id: tourId, values: { price: 150000, name: "Sunset loop" } })).toEqual({ changed: 1 });
  const saved = await t.run((ctx) => ctx.db.get("tours", tourId));
  expect(saved?.price).toBe(150000);

  const resortId = await t.run(async (ctx) => (await ctx.db.query("resorts").first())!._id);
  await expect(superAdmin.mutation(api.data.update, { table: "resorts", id: resortId, values: { permit: null } })).rejects.toThrow(/not editable/);
  await expect(superAdmin.mutation(api.data.update, { table: "resorts", id: resortId, values: { fareDestinationSlug: "nowhere" } })).rejects.toThrow(/invalid_value/);
  await expect(superAdmin.mutation(api.data.create, { table: "destinations", values: { slug: "patar" } })).rejects.toThrow(/invalid_value/);

  const log = await superAdmin.query(api.activity.page, { paginationOpts: { numItems: 5, cursor: null }, entity: "tours" });
  expect(log.page.map((r) => r.action)).toEqual(["data.update", "data.create"]);
  expect(JSON.parse(log.page[0]!.detail)).toEqual({ price: { before: 120000, after: 150000 } });

  await superAdmin.mutation(api.data.remove, { table: "tours", id: tourId });
  expect(await t.run((ctx) => ctx.db.get("tours", tourId))).toBeNull();
  const afterDelete = await superAdmin.query(api.activity.page, { paginationOpts: { numItems: 1, cursor: null }, entity: "tours" });
  expect(afterDelete.page[0]).toMatchObject({ action: "data.delete", entityId: tourId });
});

it("refuses to delete reference data that other records use", async () => {
  const t = await seededBackend();
  const superAdmin = await signInAs(t, "superadmin");
  const { destinationId, terminalId } = await t.run(async (ctx) => ({
    destinationId: (await ctx.db.query("destinations").first())!._id,
    terminalId: (await ctx.db.query("terminals").first())!._id,
  }));
  await expect(superAdmin.mutation(api.data.remove, { table: "destinations", id: destinationId })).rejects.toThrow(/record_in_use/);
  await expect(superAdmin.mutation(api.data.remove, { table: "terminals", id: terminalId })).rejects.toThrow(/record_in_use/);
});

it("grants super admin only through the server command, and logs it", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  await expect(admin.mutation(api.me.switchRole, { role: "super_admin" })).rejects.toThrow(/role_not_held/);

  expect(await t.mutation(internal.data.grantSuperAdmin, { username: "admin" })).toEqual({ granted: true });
  expect(await t.mutation(internal.data.grantSuperAdmin, { username: "admin" })).toEqual({ granted: false });
  await admin.mutation(api.me.switchRole, { role: "super_admin" });
  await expect(admin.query(api.data.tables, {})).resolves.toBeTruthy();

  const log = await admin.query(api.activity.page, { paginationOpts: { numItems: 5, cursor: null }, entity: "profiles", actor: "system" });
  expect(log.page[0]).toMatchObject({ action: "role.grant", detail: "super_admin", actor: { kind: "system" } });
});

it("filters the activity log by person and time and exports it", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const superAdmin = await signInAs(t, "superadmin");
  const before = Date.now() - 1;
  await superAdmin.mutation(api.data.create, { table: "terminals", values: { name: "North Terminal", code: "BLN-T2" } });

  const options = await admin.query(api.activity.filterOptions, {});
  expect(options.entities).toContain("terminals");
  const superId = options.actors.find((a) => a.name === "Demo Super Admin")!.id;

  const mine = await admin.query(api.activity.page, { paginationOpts: { numItems: 20, cursor: null }, actor: superId, from: before });
  expect(mine.page.map((r) => r.action)).toEqual(["data.create"]);
  const none = await admin.query(api.activity.page, { paginationOpts: { numItems: 20, cursor: null }, to: before - 60_000 });
  expect(none.page.some((r) => r.entity === "terminals")).toBe(false);
  await expect(admin.query(api.activity.page, { paginationOpts: { numItems: 20, cursor: null }, from: 2, to: 1 })).rejects.toThrow(/invalid_range/);

  const searched = await admin.query(api.activity.page, { paginationOpts: { numItems: 20, cursor: null }, search: "record created" });
  expect(searched.page.map((r) => r.label)).toEqual(["Record created"]);
  expect((await admin.query(api.activity.page, { paginationOpts: { numItems: 20, cursor: null }, search: "BLN-T2" })).page).toHaveLength(1);
  expect((await admin.query(api.activity.page, { paginationOpts: { numItems: 20, cursor: null }, search: "no such words" })).page).toHaveLength(0);

  const exported = await admin.query(api.activity.exportRows, { entity: "terminals" });
  expect(exported.truncated).toBe(false);
  expect(exported.rows[0]).toMatchObject({ action: "data.create", actor: { name: "Demo Super Admin" } });
});
