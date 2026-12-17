import resendComponent from "@convex-dev/resend/test";
import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";
import { localDate } from "./lib/time";

/** Guides and drivers listed without an account (decided 2026-12-17). */

const TENANT = "bolinao";
const later = (days: number) => localDate(Date.now() + days * 86_400_000);
const guide = { kind: "guide" as const, name: "Liza Cruz", description: "Caves and reefs", specialties: ["Caves", " Caves ", "Reefs"], certificate: null, contacts: { phone: "0917 123 4567" }, visible: true, agreed: true };
const driver = { kind: "driver" as const, name: "Ricardo Dela Cruz", description: "", specialties: [], certificate: null, vehicle: "van" as const, seats: 10, contacts: { phone: "0918 765 4321" }, visible: true, agreed: true };

async function setup() {
  const t = await seededBackend();
  resendComponent.register(t);
  return { t, boss: await signInAs(t, "superadmin") };
}
const request = (listingId: string) => ({ tenantSlug: TENANT, kind: "driver" as const, listingId, name: "Ana Reyes", mobile: "09171234567", dateFrom: later(2), time: "09:00", guests: 3, message: "Town to Patar Beach", consent: true });

describe("free-listed guides and drivers", () => {
  it("shows a guide's contacts, and LGU-certified only with a certificate still valid", async () => {
    const { t, boss } = await setup();
    const id = await boss.mutation(api.freePeople.save, guide);
    const shown = async () => (await t.query(api.freePeople.listed, { tenantSlug: TENANT })).guides;
    expect(await shown()).toMatchObject([{ name: "Liza Cruz", certified: false, specialties: ["Caves", "Reefs"], contacts: { phone: expect.any(String) } }]);
    await boss.mutation(api.freePeople.save, { ...guide, id, certificate: { number: "LGU-1", expiresOn: later(30) } });
    expect((await shown())[0]!.certified).toBe(true);
    await boss.mutation(api.freePeople.save, { ...guide, id, certificate: { number: "LGU-1", expiresOn: later(-1) } });
    expect((await shown())[0]!.certified).toBe(false);
    await boss.mutation(api.freePeople.save, { ...guide, id, visible: false });
    expect(await shown()).toEqual([]);
  });

  it("never sends a driver's number or full name to tourists", async () => {
    const { t, boss } = await setup();
    await boss.mutation(api.freePeople.save, driver);
    const listed = await t.query(api.freePeople.listed, { tenantSlug: TENANT });
    expect(listed.drivers).toMatchObject([{ name: "Ricardo C.", vehicle: "van", seats: 10 }]);
    expect(Object.keys(listed.drivers[0]!).sort()).toEqual(["description", "id", "name", "photoUrl", "seats", "vehicle"]);
  });

  it("sends a ride request to staff with the driver's number, and tells an admin", async () => {
    const { t, boss } = await setup();
    const id = await boss.mutation(api.freePeople.save, driver);
    await expect(t.mutation(api.listingInquiries.submit, { ...request(id), message: " " })).rejects.toThrow(/invalid_details/);
    await t.mutation(api.listingInquiries.submit, request(id));
    const page = async () => (await boss.query(api.listingInquiries.list, { status: "new", paginationOpts: { numItems: 10, cursor: null } })).page;
    const [row] = await page();
    expect(row).toMatchObject({ kind: "driver", listingName: "Ricardo Dela Cruz", driverPhone: expect.stringContaining("918") });
    const notes = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notes.some((n) => n.title === "Ride request for Ricardo Dela Cruz")).toBe(true);
    expect(await t.run((ctx) => ctx.db.query("trafficDays").withIndex("by_listingId_and_day", (q) => q.eq("listingId", id)).collect())).toEqual([]);
    // Deleting the driver keeps the request, without the number.
    await boss.mutation(api.freePeople.remove, { id });
    expect((await page())[0]).toMatchObject({ driverPhone: null });
    await boss.mutation(api.listingInquiries.update, { inquiryId: row!._id, status: "booked" });
  });

  it("refuses requests for a hidden driver, and for a guide", async () => {
    const { t, boss } = await setup();
    const hidden = await boss.mutation(api.freePeople.save, { ...driver, visible: false });
    const guideId = await boss.mutation(api.freePeople.save, guide);
    await expect(t.mutation(api.listingInquiries.submit, request(hidden))).rejects.toThrow(/listing_not_found/);
    await expect(t.mutation(api.listingInquiries.submit, request(guideId))).rejects.toThrow(/listing_not_found/);
  });

  it("needs the person's agreement, a way to reach them, one name each and a super admin", async () => {
    const { t, boss } = await setup();
    await expect(boss.mutation(api.freePeople.save, { ...guide, agreed: false })).rejects.toThrow(/listing_agreement_required/);
    await expect(boss.mutation(api.freePeople.save, { ...guide, contacts: {} })).rejects.toThrow(/invalid_value/);
    await expect(boss.mutation(api.freePeople.save, { ...driver, contacts: {} })).rejects.toThrow(/invalid_value/);
    await boss.mutation(api.freePeople.save, guide);
    await expect(boss.mutation(api.freePeople.save, { ...guide, name: "liza  cruz" })).rejects.toThrow(/listing_name_taken/);
    const admin = await signInAs(t, "admin");
    await expect(admin.mutation(api.freePeople.save, driver)).rejects.toThrow(/forbidden|permission/i);
    await expect(t.query(api.freePeople.adminList, { kind: "driver" })).rejects.toThrow();
  });
});
