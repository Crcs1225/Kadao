import { describe, expect, it } from "vitest";

import resendComponent from "@convex-dev/resend/test";

import { seededBackend as seeded, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { sendCountedEmail } from "./lib/emailBudget";

/** Email budget (G-04, decided 2026-12-14): counted, logged, warned once at 80 % and 100 %; invites and codes always go. */

/** The real Resend component (the auth stub has no delivery-status callback); its scheduled sends never run in tests. */
async function seededBackend() {
  const t = await seeded();
  resendComponent.register(t);
  return t;
}

const mail = (kind: "notice" | "code" | "inquiry") => ({ kind, to: "someone@example.test", subject: "Hello", text: "Hi", html: "<p>Hi</p>" });

describe("email budget", () => {
  it("warns super admins once at 80 %, then stops notices at the limit but still sends codes", async () => {
    const t = await seededBackend();
    const root = await signInAs(t, "superadmin");
    await root.mutation(api.emailHealth.setBudget, { dailyLimit: 10, monthlyLimit: 3000, inquiryDaily: 2, perBusinessDaily: 5 });
    const warnings = () => t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.title.startsWith("Email limit")));

    for (let i = 0; i < 7; i += 1) expect(await t.run((ctx) => sendCountedEmail(ctx, mail("notice")))).toBe(true);
    expect(await warnings()).toHaveLength(0);
    expect(await t.run((ctx) => sendCountedEmail(ctx, mail("notice")))).toBe(true); // 8 of 10 = 80 %
    const at80 = (await warnings()).length;
    expect(at80).toBeGreaterThan(0);
    expect(await t.run((ctx) => sendCountedEmail(ctx, mail("notice")))).toBe(true);
    expect(await warnings()).toHaveLength(at80); // not again at 9

    expect(await t.run((ctx) => sendCountedEmail(ctx, mail("notice")))).toBe(true); // 10 of 10
    expect(await t.run((ctx) => sendCountedEmail(ctx, mail("notice")))).toBe(false);
    expect(await t.run((ctx) => sendCountedEmail(ctx, mail("code")))).toBe(true);
    expect((await warnings()).some((n) => n.title.startsWith("Email limit reached"))).toBe(true);
    expect(await t.run((ctx) => ctx.db.query("emailLog").collect())).toHaveLength(11);

    const status = await root.query(api.emailHealth.status, {});
    expect(status).toMatchObject({ budget: { dailyLimit: 10 } });
  });

  it("keeps inquiries to their share of the day", async () => {
    const t = await seededBackend();
    const root = await signInAs(t, "superadmin");
    await root.mutation(api.emailHealth.setBudget, { dailyLimit: 100, monthlyLimit: 3000, inquiryDaily: 2, perBusinessDaily: 5 });
    expect(await t.run((ctx) => sendCountedEmail(ctx, mail("inquiry")))).toBe(true);
    expect(await t.run((ctx) => sendCountedEmail(ctx, mail("inquiry")))).toBe(true);
    expect(await t.run((ctx) => sendCountedEmail(ctx, mail("inquiry")))).toBe(false);
    expect(await t.run((ctx) => sendCountedEmail(ctx, mail("notice")))).toBe(true);
  });

  it("only super admins change the budget, within sensible bounds", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.mutation(api.emailHealth.setBudget, { dailyLimit: 10, monthlyLimit: 300, inquiryDaily: 2, perBusinessDaily: 5 })).rejects.toThrow();
    const root = await signInAs(t, "superadmin");
    await expect(root.mutation(api.emailHealth.setBudget, { dailyLimit: 1, monthlyLimit: 300, inquiryDaily: 2, perBusinessDaily: 5 })).rejects.toThrow();
  });
});

describe("access requests follow spam and invites (G-03)", () => {
  const form = { tenantSlug: "bolinao", kind: "boat" as const, name: "Rosel Cruz", phone: "0917 123 4567", email: "rosel@example.test", businessName: "Silaki boat", message: "Boat trips." };

  it("a phone marked as spam is answered as usual next time, but nothing is kept and no admin is told", async () => {
    const t = await seededBackend();
    await t.mutation(api.partnerLeads.submit, form);
    const admin = await signInAs(t, "admin");
    const [lead] = (await admin.query(api.partnerLeads.list, { status: "new", paginationOpts: { numItems: 10, cursor: null } })).page;
    await admin.mutation(api.partnerLeads.update, { leadId: lead!._id, status: "spam" });
    const notesBefore = (await t.run((ctx) => ctx.db.query("notifications").collect())).length;
    await t.mutation(api.partnerLeads.submit, { ...form, message: "Again" });
    expect(await admin.query(api.partnerLeads.newCount, {})).toBe(0);
    const spam = (await admin.query(api.partnerLeads.list, { status: "spam", paginationOpts: { numItems: 10, cursor: null } })).page;
    // Kept once: resending cannot fill the day's cap for real people.
    expect(spam).toHaveLength(1);
    expect((await t.run((ctx) => ctx.db.query("notifications").collect())).length).toBe(notesBefore);
  });

  it("an invite sent for a request moves it to Invited, then Account made when accepted", async () => {
    const t = await seededBackend();
    await t.mutation(api.partnerLeads.submit, form);
    const root = await signInAs(t, "superadmin");
    const [lead] = (await root.query(api.partnerLeads.list, { status: "new", paginationOpts: { numItems: 10, cursor: null } })).page;
    const inviteId = await root.mutation(internal.adminUsers.reserveInvite, { email: "rosel@example.test", role: "driver", leadId: lead!._id });
    expect(await root.mutation(internal.adminUsers.finishInvite, { inviteId, clerkInvitationId: "inv_rosel" })).toBe(true);
    expect(await t.run((ctx) => ctx.db.get("partnerLeads", lead!._id))).toMatchObject({ status: "invited", inviteBounced: false });
    const guest = t.withIdentity({ issuer: "https://clerk.example.test", subject: "user_rosel", email: "rosel@example.test", emailVerified: true });
    await guest.mutation(api.me.acceptInvite, { inviteId, phone: "09171234567" });
    expect(await t.run((ctx) => ctx.db.get("partnerLeads", lead!._id))).toMatchObject({ status: "account_created" });
  });

  it("an invite that expires unused moves the request back to Called back with a note", async () => {
    const t = await seededBackend();
    await t.mutation(api.partnerLeads.submit, form);
    const root = await signInAs(t, "superadmin");
    const [lead] = (await root.query(api.partnerLeads.list, { status: "new", paginationOpts: { numItems: 10, cursor: null } })).page;
    const inviteId = await root.mutation(internal.adminUsers.reserveInvite, { email: "rosel@example.test", role: "driver", leadId: lead!._id });
    await root.mutation(internal.adminUsers.finishInvite, { inviteId, clerkInvitationId: "inv_rosel" });
    await t.run((ctx) => ctx.db.patch("accountInvites", inviteId, { expiresAt: Date.now() - 1 }));
    await t.mutation(internal.adminUsers.redactExpiredInvite, { inviteId });
    expect(await t.run((ctx) => ctx.db.get("partnerLeads", lead!._id))).toMatchObject({ status: "contacted", note: expect.stringContaining("Invite expired") });
  });
});
