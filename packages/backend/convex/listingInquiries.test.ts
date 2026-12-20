import resendComponent from "@convex-dev/resend/test";
import { describe, expect, it } from "vitest";

import { seededBackend as seeded, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";

/** Inquiries for free listings (G-02, decided 2026-12-14). */

const TENANT = "bolinao";

async function seededBackend() {
  const t = await seeded();
  resendComponent.register(t);
  return t;
}
type T = Awaited<ReturnType<typeof seededBackend>>;

async function resort(t: T, extra: { businessEmail?: string; owned?: boolean } = {}) {
  return await t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", TENANT)).unique())!;
    const owner = extra.owned ? (await ctx.db.query("profiles").first())!._id : null;
    return await ctx.db.insert("resorts", {
      tenantId: tenant._id, ownerId: owner, name: "Casa Free", description: "Beach huts", rating: 0, ratingCount: 0, permit: null,
      ...(extra.businessEmail ? { businessEmail: extra.businessEmail } : {}),
    });
  });
}

/** Today in Manila, read when asked: a run can cross midnight. */
const today = () => localDate(Date.now());
const later = (days: number) => localDate(Date.now() + days * 86_400_000);
const ask = (listingId: string, mobile = "09171234567") => ({
  tenantSlug: TENANT, kind: "resort" as const, listingId, name: "Ana Reyes", mobile, dateFrom: later(3), dateTo: later(5), guests: 2, message: "Room for two?", consent: true,
});
const rows = (t: T) => t.run((ctx) => ctx.db.query("listingInquiries").collect());
const mails = (t: T) => t.run((ctx) => ctx.db.query("emailLog").collect());

describe("free-listing inquiries", () => {
  it("refuses an inquiry without consent, and for a partner listing", async () => {
    const t = await seededBackend();
    const id = await resort(t);
    await expect(t.mutation(api.listingInquiries.submit, { ...ask(id), consent: false })).rejects.toThrow(/consent_required/);
    const owned = await resort(t, { owned: true });
    await expect(t.mutation(api.listingInquiries.submit, ask(owned))).rejects.toThrow(/not_free_listing/);
    expect(await rows(t)).toHaveLength(0);
  });

  it("checks the details and keeps the per-number limits; bots are dropped", async () => {
    const t = await seededBackend();
    const id = await resort(t);
    await expect(t.mutation(api.listingInquiries.submit, { ...ask(id), mobile: "12345" })).rejects.toThrow(/invalid_details/);
    await expect(t.mutation(api.listingInquiries.submit, { ...ask(id), dateFrom: later(5), dateTo: later(3) })).rejects.toThrow(/invalid_details/);
    await expect(t.mutation(api.listingInquiries.submit, { ...ask(id), dateFrom: "2020-01-01", dateTo: "2020-01-02" })).rejects.toThrow(/invalid_details/);
    expect(await t.mutation(api.listingInquiries.submit, { ...ask(id), mobile: "09180000000", website: "http://spam" })).toEqual({ ok: true, already: false });
    expect(await rows(t)).toHaveLength(0);
    expect(await t.mutation(api.listingInquiries.submit, ask(id))).toEqual({ ok: true, already: false });
    expect(await t.mutation(api.listingInquiries.submit, ask(id))).toEqual({ ok: true, already: true });
    await t.mutation(api.listingInquiries.submit, ask(await resort(t)));
    await t.mutation(api.listingInquiries.submit, ask(await resort(t)));
    await expect(t.mutation(api.listingInquiries.submit, ask(await resort(t)))).rejects.toThrow(/inquiry_limit/);
  });

  it("emails a business with an email at once; without one it waits for an admin", async () => {
    const t = await seededBackend();
    const withEmail = await resort(t, { businessEmail: "hello@casa.test" });
    await t.mutation(api.listingInquiries.submit, ask(withEmail));
    expect((await rows(t))[0]).toMatchObject({ status: "sent", sentBy: "email", day: today() });
    expect(await mails(t)).toEqual([expect.objectContaining({ kind: "inquiry", to: "hello@casa.test" })]);

    const without = await resort(t);
    await t.mutation(api.listingInquiries.submit, ask(without, "09170000001"));
    expect((await rows(t)).find((i) => i.listingId === without)).toMatchObject({ status: "new", sentBy: null });
    const notes = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notes.some((n) => n.title === "Inquiry to forward: Casa Free")).toBe(true);
  });

  it("saves the inquiry as New without email when the day's inquiry budget is used up", async () => {
    const t = await seededBackend();
    const root = await signInAs(t, "superadmin");
    await root.mutation(api.emailHealth.setBudget, { dailyLimit: 100, monthlyLimit: 3000, inquiryDaily: 0, perBusinessDaily: 5 });
    await t.mutation(api.listingInquiries.submit, ask(await resort(t, { businessEmail: "hello@casa.test" })));
    expect((await rows(t))[0]).toMatchObject({ status: "new" });
    expect(await mails(t)).toHaveLength(0);
  });

  it("puts a business's sixth inquiry of the day in the end-of-day summary", async () => {
    const t = await seededBackend();
    const id = await resort(t, { businessEmail: "hello@casa.test" });
    for (let n = 0; n < 6; n += 1) await t.mutation(api.listingInquiries.submit, ask(id, `0917000000${n}`));
    const sixth = (await rows(t)).find((i) => i.mobile === "09170000005")!;
    expect(sixth).toMatchObject({ status: "new", inSummary: true });
    expect(await mails(t)).toHaveLength(5);
    await t.mutation(internal.listingInquiries.sendSummaries, {});
    expect(await t.run((ctx) => ctx.db.get("listingInquiries", sixth._id))).toMatchObject({ status: "sent", sentBy: "summary", inSummary: false });
    expect(await mails(t)).toHaveLength(6);
  });

  it("only admins list and update inquiries; booked keeps nights and amount; spam numbers stay in Spam", async () => {
    const t = await seededBackend();
    const id = await resort(t);
    await t.mutation(api.listingInquiries.submit, ask(id));
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.query(api.listingInquiries.list, { status: "new", paginationOpts: { numItems: 10, cursor: null } })).rejects.toThrow();
    const admin = await signInAs(t, "admin");
    const [inquiry] = (await admin.query(api.listingInquiries.list, { status: "new", paginationOpts: { numItems: 10, cursor: null } })).page;
    await expect(tourist.mutation(api.listingInquiries.update, { inquiryId: inquiry!._id, status: "booked" })).rejects.toThrow();
    await admin.mutation(api.listingInquiries.update, { inquiryId: inquiry!._id, status: "booked", nights: 2, amount: 350_000 });
    expect(await t.run((ctx) => ctx.db.get("listingInquiries", inquiry!._id))).toMatchObject({ status: "booked", sentBy: "admin", nights: 2, amount: 350_000 });

    await admin.mutation(api.listingInquiries.update, { inquiryId: inquiry!._id, status: "spam" });
    await t.mutation(api.listingInquiries.submit, ask(await resort(t)));
    expect(await admin.query(api.listingInquiries.newCount, {})).toBe(0);
  });

  it("treats +639 and 09 as the same number, and tells the admins once while inquiries wait", async () => {
    const t = await seededBackend();
    const id = await resort(t);
    await t.mutation(api.listingInquiries.submit, ask(id, "09171234567"));
    expect(await t.mutation(api.listingInquiries.submit, ask(id, "+639171234567"))).toEqual({ ok: true, already: true });
    await t.mutation(api.listingInquiries.submit, ask(await resort(t), "+63 917 123 4567"));
    await t.mutation(api.listingInquiries.submit, ask(await resort(t), "0917-123-4567"));
    await expect(t.mutation(api.listingInquiries.submit, ask(await resort(t), "+639171234567"))).rejects.toThrow(/inquiry_limit/);
    const notes = await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.title.startsWith("Inquiry to forward")));
    const admins = new Set(notes.map((n) => n.profileId));
    expect(notes).toHaveLength(admins.size);
  });

  it("keeps a spam number in Spam however many inquiries came since", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    await t.mutation(api.listingInquiries.submit, ask(await resort(t), "09170000009"));
    const [first] = await rows(t);
    await admin.mutation(api.listingInquiries.update, { inquiryId: first!._id, status: "spam" });
    await t.run(async (ctx) => {
      for (let n = 0; n < 12; n += 1) await ctx.db.insert("listingInquiries", { ...first!, _id: undefined, _creationTime: undefined, status: "no_booking", day: "2026-01-01" } as never);
    });
    await t.mutation(api.listingInquiries.submit, ask(await resort(t), "09170000009"));
    expect((await rows(t)).filter((i) => i.day === today() && i.status === "spam")).toHaveLength(2);
  });

  it("deletes inquiries after 180 days", async () => {
    const t = await seededBackend();
    await t.mutation(api.listingInquiries.submit, ask(await resort(t)));
    const [row] = await rows(t);
    await t.run((ctx) => ctx.db.patch("listingInquiries", row!._id, { at: Date.now() - 181 * 86_400_000 }));
    await t.mutation(internal.listingInquiries.purgeOld, {});
    expect(await rows(t)).toHaveLength(0);
  });
});
