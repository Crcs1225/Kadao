import { checkPartnerForm, PARTNER_FORMS, PARTNER_KINDS, type PartnerKind } from "@kadao/core";
import { describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { localDate } from "./lib/time";

const DAY = 24 * 60 * 60 * 1000;
const nextYear = () => localDate(Date.now() + 365 * DAY);
const answers = (): Record<PartnerKind, Record<string, string>> => ({
  driver: { licenseNo: "n01-23-456789", licenseExpiresOn: nextYear(), registrationNo: "cr 1234", registrationExpiresOn: nextYear(), plate: "abc 123", seats: "4" },
  guide: { bio: "Born in Bolinao, I know every cave.", specialties: "caves, history", hourlyRate: "350", certificateNo: "LGU-77", certificateExpiresOn: nextYear() },
  resort: { name: "Test Cove", stayType: "transient", address: "Patar Road", description: "Two rooms by the sea.", permitExpiresOn: nextYear() },
  restaurant: { name: "Test Kainan", cuisine: "Filipino", address: "Poblacion", openingHours: "9 AM - 9 PM daily" },
});
type Client = Awaited<ReturnType<typeof signInAs>>;
const JPG = new Uint8Array([255, 216, 255, 224, 0, 0]).buffer;

const profileOf = (t: TestBackend, username: string) => t.run(async (ctx) => (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique())!);
async function papers(c: Client, kind: PartnerKind) {
  const files = [];
  for (const f of PARTNER_FORMS[kind].files) files.push({ key: f.key, fileId: await c.action(api.media.upload, { purpose: "partner_paper", mime: "image/jpeg", bytes: JPG }) });
  return files;
}
/** The demo tourist with a mobile number and a photo, ready to apply. */
async function applicant(t: TestBackend) {
  const c = await signInAs(t, "tourist");
  await c.mutation(api.me.setPhone, { phone: "0917 555 0101" });
  await c.mutation(api.me.setPhoto, { photoId: await c.action(api.media.upload, { purpose: "profile_photo", mime: "image/jpeg", bytes: JPG }) });
  return c;
}
const send = async (c: Client, kind: PartnerKind, values = answers()[kind]) => c.mutation(api.partners.apply, { kind, values, files: await papers(c, kind), acceptTerms: true });

describe("applying to work with Kadao", () => {
  it("approving gives the role and a working record, for every kind", async () => {
    const t = await seededBackend();
    const c = await applicant(t);
    const admin = await signInAs(t, "admin");
    for (const kind of PARTNER_KINDS) {
      const id = await send(c, kind);
      expect((await c.query(api.partners.mine, {}))!.kinds.find((k) => k.kind === kind)).toMatchObject({ partner: false, application: { status: "submitted" } });
      const again = { kind, values: answers()[kind], files: [], acceptTerms: true as const };
      await expect(c.mutation(api.partners.apply, again)).rejects.toThrow(/application_open/);
      const [row] = (await admin.query(api.partners.page, { status: "submitted", paginationOpts: { numItems: 10, cursor: null } })).page;
      expect(row).toMatchObject({ _id: id, kind, applicant: { name: "Marc", phone: "09175550101" } });
      expect(row!.files).toHaveLength(PARTNER_FORMS[kind].files.length);
      expect(row!.files[0]!.url).toBeTruthy();
      await admin.mutation(api.partners.decide, { applicationId: id, approve: true });
      expect((await c.query(api.partners.mine, {}))!.kinds.find((k) => k.kind === kind)).toMatchObject({ partner: true, application: { status: "approved" } });
      await expect(c.mutation(api.partners.apply, again)).rejects.toThrow(/already_partner/);
      await expect(admin.mutation(api.partners.decide, { applicationId: id, approve: false, note: "Too late" })).rejects.toThrow(/application_closed/);
    }
    const me = await profileOf(t, "tourist");
    expect(me).toMatchObject({ roles: ["tourist", "driver", "guide", "resort", "restaurant"], activeRole: "tourist" });

    // The new driver can go online at once, and passengers see their photo.
    await c.mutation(api.me.switchRole, { role: "driver" });
    expect(await c.query(api.dispatch.driverAccount, {})).toMatchObject({ status: "approved", plate: "ABC 123" });
    await c.mutation(api.dispatch.goOnline, {});
    await c.mutation(api.me.switchRole, { role: "guide" });
    expect(await c.query(api.guides.dashboard, { onDate: localDate(Date.now()) })).toMatchObject({ status: "approved", certificateValid: true, listed: true });
    await c.mutation(api.me.switchRole, { role: "restaurant" });
    expect((await c.query(api.restaurants.mine, {}))!.restaurant).toMatchObject({ name: "Test Kainan", status: "approved" });
    const resort = await t.run(async (ctx) => (await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).eq("ownerId", me._id)).first())!);
    // The permit now belongs to the resort, so closing the application cannot delete it.
    expect(resort).toMatchObject({ name: "Test Cove", stayType: "transient", permit: { status: "on_file" } });
    expect(await t.run(async (ctx) => (await ctx.storage.getUrl(resort.permitFileId!)) !== null)).toBe(true);
  });

  it("is refused without a mobile number, a photo, the papers or valid answers", async () => {
    const t = await seededBackend();
    const c = await signInAs(t, "tourist");
    const me = await profileOf(t, "tourist");
    await t.run((ctx) => ctx.db.patch("profiles", me._id, { phone: null }));
    await expect(send(c, "driver")).rejects.toThrow(/application_needs_phone/);
    await c.mutation(api.me.setPhone, { phone: "0917 555 0101" });
    await expect(send(c, "driver")).rejects.toThrow(/application_needs_photo/);
    await applicant(t);
    const one = (await papers(c, "driver")).slice(0, 1);
    await expect(c.mutation(api.partners.apply, { kind: "driver", values: answers().driver, files: one, acceptTerms: true })).rejects.toThrow(/application_needs_papers/);
    await expect(c.mutation(api.partners.apply, { kind: "driver", values: answers().driver, files: [...one, ...one], acceptTerms: true })).rejects.toThrow(/application_needs_papers/);
    vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ["Date"] }); // the upload limit is per minute
    try {
      await expect(send(c, "driver", { ...answers().driver, licenseExpiresOn: "2020-01-01" })).rejects.toThrow(/invalid_application/);
    } finally {
      vi.useRealTimers();
    }
    // Someone else's upload cannot be attached.
    const other = await signInAs(t, "driver01");
    await expect(c.mutation(api.partners.apply, { kind: "restaurant", values: answers().restaurant, files: await papers(other, "restaurant"), acceptTerms: true })).rejects.toThrow(/upload_not_owned/);
  });

  it("a declined applicant reads why and can apply again; papers are deleted when withdrawn and 30 days after a refusal", async () => {
    const t = await seededBackend();
    const c = await applicant(t);
    const admin = await signInAs(t, "admin");
    const first = await send(c, "guide");
    await expect(admin.mutation(api.partners.decide, { applicationId: first, approve: false })).rejects.toThrow(/invalid_reason/);
    await admin.mutation(api.partners.decide, { applicationId: first, approve: false, note: "The certificate photo is blurred." });
    expect((await c.query(api.partners.mine, {}))!.kinds.find((k) => k.kind === "guide")!.application).toMatchObject({ status: "rejected", note: "The certificate photo is blurred.", values: { certificateNo: "LGU-77" } });
    expect((await profileOf(t, "tourist")).roles).toEqual(["tourist"]);

    const second = await send(c, "guide");
    const files = await t.run(async (ctx) => (await ctx.db.get("partnerApplications", second))!.files);
    await c.mutation(api.partners.withdraw, { applicationId: second });
    expect(await t.run((ctx) => ctx.storage.getUrl(files[0]!.fileId))).toBeNull();

    const kept = await t.run(async (ctx) => (await ctx.db.get("partnerApplications", first))!.files[0]!.fileId);
    await t.mutation(internal.partners.purgeClosed, {});
    expect(await t.run((ctx) => ctx.db.get("partnerApplications", first))).not.toBeNull();
    await t.run((ctx) => ctx.db.patch("partnerApplications", first, { decidedAt: Date.now() - 31 * DAY }));
    await t.mutation(internal.partners.purgeClosed, {});
    expect(await t.run((ctx) => ctx.db.get("partnerApplications", first))).toBeNull();
    expect(await t.run((ctx) => ctx.storage.getUrl(kept))).toBeNull();
  });

  it("only admins see and decide applications, never their own", async () => {
    const t = await seededBackend();
    const c = await applicant(t);
    const id = await send(c, "restaurant");
    const paginationOpts = { numItems: 10, cursor: null };
    for (const who of ["tourist", "dispatcher", "lgu"]) {
      const x = await signInAs(t, who);
      await expect(x.query(api.partners.page, { status: "submitted", paginationOpts })).rejects.toThrow(/forbidden/);
      await expect(x.mutation(api.partners.decide, { applicationId: id, approve: true })).rejects.toThrow(/forbidden/);
      await expect(x.mutation(api.partners.createFor, { kind: "guide", username: "newguide", password: "a-long-password", name: "New", phone: "09175550000", values: answers().guide })).rejects.toThrow(/forbidden/);
    }
    const me = await profileOf(t, "tourist");
    await t.run((ctx) => ctx.db.patch("profiles", me._id, { roles: ["tourist", "admin"], activeRole: "admin" }));
    await expect(c.mutation(api.partners.decide, { applicationId: id, approve: true })).rejects.toThrow(/own_application/);
    const other = await signInAs(t, "driver01");
    await expect(other.mutation(api.partners.withdraw, { applicationId: id })).rejects.toThrow(/application_not_found/);
  });

  it("an admin makes the account for someone: it signs in with the role ready", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "superadmin");
    const base = { password: "a-long-password", name: "Aling Nena", phone: "0917 555 0000" };
    for (const kind of PARTNER_KINDS) {
      const id: Id<"profiles"> = await admin.mutation(api.partners.createFor, { ...base, kind, username: `new_${kind}`, values: answers()[kind] });
      expect(await t.run((ctx) => ctx.db.get("profiles", id))).toMatchObject({ roles: [kind], activeRole: kind, phone: "09175550000" });
    }
    await expect(admin.mutation(api.partners.createFor, { ...base, kind: "guide", username: "new_guide", values: answers().guide })).rejects.toThrow(/driver_username_taken/);
    await expect(admin.mutation(api.partners.createFor, { ...base, kind: "guide", username: "other_guide", password: "short", values: answers().guide })).rejects.toThrow(/invalid_new_account/);
    const signedIn = await t.mutation(api.auth.signInWithUsernamePassword, { username: "new_driver", password: "a-long-password" });
    expect(signedIn.status).toBe("complete");
  });

  it("guides, stays and restaurants join without papers; drivers cannot (decided 2026-12-17)", async () => {
    const t = await seededBackend();
    const c = await applicant(t);
    const admin = await signInAs(t, "admin");
    const me = await profileOf(t, "tourist");
    const none = { files: [], acceptTerms: true as const };
    await expect(c.mutation(api.partners.apply, { kind: "driver", values: answers().driver, ...none })).rejects.toThrow(/application_needs_papers/);
    // A permit date without the permit itself counts for nothing.
    for (const kind of ["guide", "resort", "restaurant"] as const) {
      const values = kind === "restaurant" ? { ...answers().restaurant, permitExpiresOn: nextYear() } : answers()[kind];
      await admin.mutation(api.partners.decide, { applicationId: await c.mutation(api.partners.apply, { kind, values, ...none }), approve: true });
    }
    const made = await t.run(async (ctx) => ({
      guide: await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique(),
      resort: await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), me._id)).first(),
      restaurant: await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first(),
    }));
    expect(made.guide).toMatchObject({ status: "approved", certificateUnchecked: true });
    expect(made.resort).toMatchObject({ name: "Test Cove", permit: null });
    expect(made.restaurant!.permit).toBeUndefined();
    // Listed, but not as certified.
    expect(await t.query(api.guides.get, { guideId: made.guide!._id, onDate: localDate(Date.now()) })).toMatchObject({ certificate: null });
  });

  it("the form itself explains what is wrong", () => {
    const { ok, problems } = checkPartnerForm("guide", { bio: "Hi", hourlyRate: "1", certificateExpiresOn: "soon" }, "2026-12-10");
    expect(ok).toBe(false);
    expect(Object.keys(problems).sort()).toEqual(["bio", "certificateExpiresOn", "hourlyRate"]);
    for (const kind of PARTNER_KINDS) expect(checkPartnerForm(kind, answers()[kind], localDate(Date.now())).problems).toEqual({});
  });
});
