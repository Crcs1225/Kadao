import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, signUpTourist, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";

afterEach(() => vi.useRealTimers());

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]).buffer;
const REPORT = { whatHappened: "The map stays white", steps: "Open Book, tap the map", expected: "A map", severity: "annoying" as const, phoneModel: "Vivo Y17s", appVersion: "1.5.0", photoIds: [] };
const PAGE = { paginationOpts: { numItems: 10, cursor: null } };
type Person = Awaited<ReturnType<typeof signInAs>>;

const screenshot = (who: Person) => who.action(api.media.upload, { purpose: "bug_report", mime: "image/png", bytes: PNG });
const rows = (t: TestBackend) => t.run((ctx) => ctx.db.query("bugReports").collect());
const fileExists = (t: TestBackend, id: Awaited<ReturnType<typeof screenshot>>) => t.run(async (ctx) => (await ctx.storage.getUrl(id)) !== null);

describe("sending a problem report", () => {
  it("is open to every signed-in role, and to nobody else", async () => {
    const t = await seededBackend();
    await expect(t.mutation(api.bugReports.submit, REPORT)).rejects.toThrow(/not_signed_in/);
    expect(await t.query(api.bugReports.mine, {})).toBeNull();
    for (const name of ["tourist", "driver01"]) {
      const person = await signInAs(t, name);
      await person.mutation(api.bugReports.submit, REPORT);
      expect(await person.query(api.bugReports.mine, {})).toMatchObject({ left: 4, reports: [{ whatHappened: REPORT.whatHappened, status: "new", reply: null }] });
    }
  });

  it("checks the text and the number of screenshots on the server", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.mutation(api.bugReports.submit, { ...REPORT, steps: "  " })).rejects.toThrow(/invalid_details/);
    const photoIds = [];
    for (let n = 0; n < 4; n += 1) photoIds.push(await screenshot(tourist));
    await expect(tourist.mutation(api.bugReports.submit, { ...REPORT, photoIds })).rejects.toThrow(/invalid_details/);
    await tourist.mutation(api.bugReports.submit, { ...REPORT, photoIds: photoIds.slice(0, 3) });
    expect((await rows(t))[0]!.photoIds).toHaveLength(3);
  });

  it("takes only the person's own unused bug screenshots", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await signInAs(t, "driver01");
    const photoId = await screenshot(tourist);
    await expect(driver.mutation(api.bugReports.submit, { ...REPORT, photoIds: [photoId] })).rejects.toThrow(/upload_not_owned/);
    await expect(tourist.mutation(api.bugReports.submit, { ...REPORT, photoIds: [photoId, photoId] })).rejects.toThrow(/upload_not_owned/);
    const other = await tourist.action(api.media.upload, { purpose: "payment_proof", mime: "image/png", bytes: PNG });
    await expect(tourist.mutation(api.bugReports.submit, { ...REPORT, photoIds: [other] })).rejects.toThrow(/upload_not_owned/);
    await expect(tourist.action(api.media.upload, { purpose: "bug_report", mime: "application/pdf", bytes: new TextEncoder().encode("%PDF-1.7").buffer })).rejects.toThrow(/invalid_upload_file/);
  });

  it("stops at 5 a day for each account and opens again at midnight in Manila", async () => {
    vi.useFakeTimers({ now: Date.parse("2027-01-10T15:00:00Z"), toFake: ["Date"] }); // 23:00 in Manila
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    for (let n = 0; n < 5; n += 1) await tourist.mutation(api.bugReports.submit, REPORT);
    await expect(tourist.mutation(api.bugReports.submit, REPORT)).rejects.toThrow(/bug_report_limit/);
    expect((await tourist.query(api.bugReports.mine, {}))!.left).toBe(0);
    await (await signInAs(t, "driver01")).mutation(api.bugReports.submit, REPORT);
    vi.setSystemTime(Date.parse("2027-01-10T16:01:00Z"));
    await tourist.mutation(api.bugReports.submit, REPORT);
  });
});

describe("answering problem reports", () => {
  it("is for admins only", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await tourist.mutation(api.bugReports.submit, REPORT);
    const reportId = (await rows(t))[0]!._id;
    for (const person of [tourist, await signInAs(t, "lgu")]) {
      await expect(person.query(api.bugReports.list, PAGE)).rejects.toThrow(/forbidden/);
      await expect(person.query(api.bugReports.detail, { reportId })).rejects.toThrow(/forbidden/);
      await expect(person.mutation(api.bugReports.update, { reportId, status: "fixed", reply: "" })).rejects.toThrow(/forbidden/);
    }
  });

  it("hides another town's reports", async () => {
    const t = await seededBackend();
    await (await signInAs(t, "tourist")).mutation(api.bugReports.submit, REPORT);
    const admin = await signInAs(t, "admin");
    const reportId = (await rows(t))[0]!._id;
    await t.run(async (ctx) => {
      const { _id, _creationTime, ...tenant } = (await ctx.db.query("tenants").first())!;
      await ctx.db.patch("bugReports", reportId, { tenantId: await ctx.db.insert("tenants", { ...tenant, slug: "elsewhere" }) });
    });
    expect((await admin.query(api.bugReports.list, PAGE)).page).toEqual([]);
    expect(await admin.query(api.bugReports.detail, { reportId })).toBeNull();
    await expect(admin.mutation(api.bugReports.update, { reportId, status: "fixed", reply: "" })).rejects.toThrow(/report_not_found/);
  });

  it("filters by status, severity and words", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await tourist.mutation(api.bugReports.submit, REPORT);
    await tourist.mutation(api.bugReports.submit, { ...REPORT, whatHappened: "Cannot pay", severity: "blocked" });
    const admin = await signInAs(t, "admin");
    const found = async (args: { status?: "new" | "fixed"; severity?: "blocked" | "small"; search?: string }) => (await admin.query(api.bugReports.list, { ...PAGE, ...args })).page.map((r) => r.whatHappened);
    expect(await found({})).toEqual(["Cannot pay", REPORT.whatHappened]);
    expect(await found({ severity: "blocked" })).toEqual(["Cannot pay"]);
    expect(await found({ status: "new", severity: "small" })).toEqual([]);
    expect(await found({ status: "fixed" })).toEqual([]);
    expect(await found({ search: "MAP" })).toEqual([REPORT.whatHappened]);
  });

  it("tells the tester the new status and the reply, once", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await tourist.mutation(api.bugReports.submit, { ...REPORT, photoIds: [await screenshot(tourist)] });
    const admin = await signInAs(t, "admin");
    const report = (await rows(t))[0]!;
    expect((await admin.query(api.bugReports.detail, { reportId: report._id }))!.photoUrls).toHaveLength(1);
    const answer = { reportId: report._id, status: "fixed" as const, reply: " Update to 1.5.1. " };
    await admin.mutation(api.bugReports.update, answer);
    await admin.mutation(api.bugReports.update, answer);
    expect((await tourist.query(api.bugReports.mine, {}))!.reports[0]).toMatchObject({ status: "fixed", reply: "Update to 1.5.1." });
    const notices = await t.run((ctx) => ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", report.reporterId)).collect());
    expect(notices.filter((n) => n.title === "Your problem report: Fixed")).toHaveLength(1);
    expect((await rows(t))[0]!.closedAt).toBeTypeOf("number");
    await admin.mutation(api.bugReports.update, { ...answer, status: "checking" });
    expect((await rows(t))[0]!.closedAt).toBeUndefined();
  });

  it("alerts the admins at once only when the tester is stuck", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const alerts = async () => (await t.run((ctx) => ctx.db.query("notifications").collect())).filter((n) => n.title === "A tester can't continue").length;
    await tourist.mutation(api.bugReports.submit, REPORT);
    expect(await alerts()).toBe(0);
    await tourist.mutation(api.bugReports.submit, { ...REPORT, severity: "blocked" });
    expect(await alerts()).toBeGreaterThan(0);
  });
});

describe("privacy of problem reports", () => {
  it("deletes a closed report and its screenshots after 180 days, never an open one", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const photoId = await screenshot(tourist);
    await tourist.mutation(api.bugReports.submit, { ...REPORT, photoIds: [photoId] });
    await tourist.mutation(api.bugReports.submit, REPORT);
    const [closed, open] = await rows(t);
    const age = (days: number) => t.run((ctx) => ctx.db.patch("bugReports", closed!._id, { status: "fixed", closedAt: Date.now() - days * 86_400_000 }));
    await age(179);
    await t.mutation(internal.bugReports.purgeOld, {});
    expect(await rows(t)).toHaveLength(2);
    await age(181);
    await t.mutation(internal.bugReports.purgeOld, {});
    expect((await rows(t)).map((r) => r._id)).toEqual([open!._id]);
    expect(await fileExists(t, photoId)).toBe(false);
  });

  it("is in the person's data export and goes with the account", async () => {
    const t = await seededBackend();
    const me = await signUpTourist(t, "tester@example.com");
    const photoId = await screenshot(me);
    await me.mutation(api.bugReports.submit, { ...REPORT, photoIds: [photoId] });
    const [exported] = (await me.query(api.me.exportData, {})).records.problemReports!;
    expect(exported).toMatchObject({ whatHappened: REPORT.whatHappened, phoneModel: REPORT.phoneModel });
    expect(exported).not.toHaveProperty("photoIds");
    await me.mutation(api.me.deleteAccount, { confirm: "DELETE" });
    expect(await rows(t)).toEqual([]);
    expect(await fileExists(t, photoId)).toBe(false);
  });
});
