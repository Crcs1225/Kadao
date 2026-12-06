import { expect, it, vi } from "vitest";
import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";

it("only grants an invitation once to its verified Clerk recipient and rejects revoked or expired invites", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const root = await signInAs(t, "superadmin");
  const args = { email: "Beta@example.test", role: "super_admin" as const };
  await expect(admin.action(api.adminUsers.sendInvite, args)).rejects.toThrow(/forbidden/);
  await expect(admin.query(api.adminUsers.listInvites, { paginationOpts: { cursor: null, numItems: 10 } })).rejects.toThrow(/forbidden/);

  const id = await root.mutation(internal.adminUsers.reserveInvite, args);
  await expect(root.mutation(internal.adminUsers.reserveInvite, args)).rejects.toThrow(/invite_already_pending/);
  const identity = { issuer: "https://clerk.example.test", subject: "user_beta", email: "beta@example.test" };
  const guest = t.withIdentity({ ...identity, emailVerified: true });
  await expect(guest.mutation(api.me.acceptInvite, { inviteId: id })).rejects.toThrow(/invite_unavailable/);
  expect(await root.mutation(internal.adminUsers.finishInvite, { inviteId: id, clerkInvitationId: "inv_beta" })).toBe(true);
  await expect(t.withIdentity(identity).mutation(api.me.acceptInvite, { inviteId: id })).rejects.toThrow(/verified_email_required/);
  await expect(t.withIdentity({ ...identity, email: "other@example.test", emailVerified: true })
    .mutation(api.me.acceptInvite, { inviteId: id })).rejects.toThrow(/invite_unavailable/);

  expect(await guest.query(api.me.previewInvite, { inviteId: id })).toMatchObject({ email: "beta@example.test", role: "super_admin", accepted: false });
  expect(await t.withIdentity({ ...identity, email: "other@example.test", emailVerified: true })
    .query(api.me.previewInvite, { inviteId: id })).toBeNull();
  const profileId = await guest.mutation(api.me.acceptInvite, { inviteId: id });
  expect(await guest.mutation(api.me.acceptInvite, { inviteId: id })).toBe(profileId);
  expect(await guest.query(api.me.profile, {})).toMatchObject({ _id: profileId, activeRole: "super_admin", roles: ["tourist", "super_admin"] });
  expect((await root.query(api.adminUsers.listInvites, { paginationOpts: { cursor: null, numItems: 10 } })).page)
    .toEqual([expect.objectContaining({ _id: id, email: null, status: "accepted" })]);

  const next = await root.mutation(internal.adminUsers.reserveInvite, { ...args, role: "admin" });
  await root.mutation(internal.adminUsers.finishInvite, { inviteId: next, clerkInvitationId: "inv_next" });
  await root.mutation(api.adminUsers.revokeInvite, { inviteId: next });
  await expect(guest.mutation(api.me.acceptInvite, { inviteId: next })).rejects.toThrow(/invite_unavailable/);

  const another = await root.mutation(internal.adminUsers.reserveInvite, { ...args, role: "admin" });
  await root.mutation(internal.adminUsers.finishInvite, { inviteId: another, clerkInvitationId: "inv_another" });
  await t.run((ctx) => ctx.db.patch("accountInvites", another, { expiresAt: 0 }));
  await expect(guest.mutation(api.me.acceptInvite, { inviteId: another })).rejects.toThrow(/invite_unavailable/);
  expect((await guest.query(api.me.profile, {}))?.roles).toEqual(["tourist", "super_admin"]);

  const existingInvite = await root.mutation(internal.adminUsers.reserveInvite, { ...args, role: "admin" });
  await root.mutation(internal.adminUsers.finishInvite, { inviteId: existingInvite, clerkInvitationId: "inv_existing" });
  expect(await guest.mutation(api.me.acceptInvite, { inviteId: existingInvite })).toBe(profileId);
  expect(await guest.query(api.me.profile, {})).toMatchObject({ activeRole: "super_admin", roles: ["tourist", "super_admin", "admin"] });
  await expect(guest.mutation(api.adminUsers.removeInvitedRole, { inviteId: id })).rejects.toThrow(/invite_unavailable/);
  await root.mutation(api.adminUsers.removeInvitedRole, { inviteId: id });
  expect(await guest.query(api.me.profile, {})).toMatchObject({ activeRole: "tourist", roles: ["tourist", "admin"] });
  await expect(guest.mutation(api.me.acceptInvite, { inviteId: id })).rejects.toThrow(/invite_unavailable/);
});

it("reconciles ambiguous Clerk delivery without sending another invitation", async () => {
  const t = await seededBackend();
  const root = await signInAs(t, "superadmin");
  vi.stubEnv("CLERK_SECRET_KEY", "sk_test_mock");
  const args = { email: "beta-delivery@example.test", role: "driver" as const };
  let reference = "";
  const fetchMock = vi.fn(async (_url: string | URL, options?: RequestInit) => {
    if (options?.method === "POST") {
      const request = JSON.parse(String(options.body));
      reference = request.public_metadata.kadaoInviteId;
      expect(request.redirect_url).toContain(`?invite=${reference}`);
      throw new Error("response lost");
    }
    return Response.json([{ id: "inv_recovered", email_address: args.email, status: "pending", public_metadata: { kadaoInviteId: reference } }]);
  });
  vi.stubGlobal("fetch", fetchMock);
  try {
    await expect(root.action(api.adminUsers.sendInvite, args)).rejects.toThrow(/invite_delivery_unknown/);
    const [invite] = (await root.query(api.adminUsers.listInvites, { paginationOpts: { cursor: null, numItems: 10 } })).page;
    expect(invite).toMatchObject({ status: "delivery_unknown", role: "driver" });
    await expect(root.action(api.adminUsers.sendInvite, args)).rejects.toThrow(/invite_already_pending/);
    await root.action(api.adminUsers.checkInviteDelivery, { inviteId: invite._id });
    expect((await root.query(api.adminUsers.listInvites, { paginationOpts: { cursor: null, numItems: 10 } })).page[0])
      .toMatchObject({ status: "pending" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
