import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";

describe("personal details", () => {
  it("validates and saves details; optional parts can be left blank; SOS shows the emergency contact", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const blank = { street: "", city: "", province: "" };
    await expect(tourist.mutation(api.me.updateDetails, { name: "Marc", phone: "12345", birthday: null, address: null, emergencyContact: null })).rejects.toThrow(/invalid_details/);
    await expect(tourist.mutation(api.me.updateDetails, { name: "Marc", phone: "", birthday: "2020-01-01", address: null, emergencyContact: null })).rejects.toThrow(/invalid_details/);
    await tourist.mutation(api.me.updateDetails, {
      name: "Marc  Reyes", phone: "0917 123 4567", birthday: "1995-06-15", address: blank,
      emergencyContact: { name: "Ana Reyes", relationship: "sister", phone: "0918-765-4321" },
    });
    expect(await tourist.query(api.me.details, {})).toMatchObject({
      name: "Marc Reyes", phone: "09171234567", birthday: "1995-06-15", address: null,
      emergencyContact: { name: "Ana Reyes", relationship: "sister", phone: "09187654321" },
    });
    expect(await t.query(api.me.details, {})).toBeNull();

    const me = await t.run(async (ctx) => (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!);
    await t.run((ctx) => ctx.db.insert("sosEvents", { tenantId: me.tenantId, profileId: me._id, bookingId: null, lat: null, lng: null } as never));
    const admin = await signInAs(t, "admin");
    expect((await admin.query(api.adminReports.activeSos, {}))[0]).toMatchObject({ phone: "09171234567", emergencyContact: { name: "Ana Reyes" } });
  });
});
