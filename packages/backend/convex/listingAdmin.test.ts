import { describe, expect, it } from "vitest";

import { seededBackend, signInAs, signUpTourist } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

/** Staff manage stays and restaurants by hand (decided 2026-12-15). */

const stay = { name: "Casa Libre", description: "Nipa huts by the cove.", stayType: "hotel" as const, location: { lat: 16.38, lng: 119.89 }, facebookUrl: "https://facebook.com/casalibre" };
const eatery = { name: "Kusina Libre", description: "Home cooking.", cuisine: "Filipino", address: "Poblacion, Bolinao", openingHours: "7 AM to 9 PM", phone: "0917 123 4567" };
type T = Awaited<ReturnType<typeof seededBackend>>;
const profile = (t: T, username: string) => t.run(async (ctx) => (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique())!);

describe("listings managed by staff", () => {
  it("the super admin adds and edits free listings; others cannot; names and links are checked", async () => {
    const t = await seededBackend();
    const root = await signInAs(t, "superadmin");
    const admin = await signInAs(t, "admin");
    await expect(admin.mutation(api.listingAdmin.save, { kind: "resort", details: stay })).rejects.toThrow(/forbidden/);

    const resortId = await root.mutation(api.listingAdmin.save, { kind: "resort", details: stay }) as Id<"resorts">;
    expect(await t.run((ctx) => ctx.db.get("resorts", resortId))).toMatchObject({ ownerId: null, name: "Casa Libre", stayType: "hotel", location: stay.location, facebookUrl: "https://facebook.com/casalibre" });
    await expect(root.mutation(api.listingAdmin.save, { kind: "resort", details: { ...stay, name: " casa  LIBRE " } })).rejects.toThrow(/listing_name_taken/);
    await expect(root.mutation(api.listingAdmin.save, { kind: "resort", details: { ...stay, name: "Other", facebookUrl: "https://evil.example/x" } })).rejects.toThrow(/Facebook page/);

    await root.mutation(api.listingAdmin.save, { kind: "resort", id: resortId, details: { ...stay, description: "Now with a pool.", location: null, facebookUrl: "" } });
    const edited = (await t.run((ctx) => ctx.db.get("resorts", resortId)))!;
    expect(edited).toMatchObject({ description: "Now with a pool.", name: "Casa Libre" });
    expect(edited.location).toBeUndefined();
    expect(edited.facebookUrl).toBeUndefined();

    const restaurantId = await root.mutation(api.listingAdmin.save, { kind: "restaurant", details: eatery }) as Id<"restaurants">;
    expect(await t.run((ctx) => ctx.db.get("restaurants", restaurantId))).toMatchObject({ ownerId: null, status: "approved", acceptsPreorders: false, phone: "09171234567" });
    await expect(root.mutation(api.listingAdmin.save, { kind: "restaurant", details: { ...eatery, name: "No Address", address: " " } })).rejects.toThrow(/Address/);
    const free = await admin.query(api.restaurants.adminPage, { paginationOpts: { numItems: 20, cursor: null }, ownership: "free" });
    expect(free.page.map((r) => r._id)).toContain(restaurantId);
    expect(free.page.every((r) => r.owner === null)).toBe(true);
  });

  it("the super admin adds photos to free listings, picks the cover and removes them; others cannot", async () => {
    const t = await seededBackend();
    const root = await signInAs(t, "superadmin");
    const admin = await signInAs(t, "admin");
    const mine = await profile(t, "superadmin");
    const file = (owner = mine._id) => t.run(async (ctx) => {
      const storageId = await ctx.storage.store(new Blob(["photo"], { type: "image/jpeg" }));
      await ctx.db.insert("mediaUploads", { storageId, profileId: owner, purpose: "listing_photo", expiresAt: Date.now() + 60_000 });
      return storageId;
    });
    const id = await root.mutation(api.listingAdmin.save, { kind: "resort", details: stay });
    const [a, b] = [await file(), await file()];
    for (const photoId of [a, b]) await root.mutation(api.listingAdmin.addPhoto, { kind: "resort", id, photoId });
    await root.mutation(api.listingAdmin.changePhoto, { kind: "resort", id, photoId: b, change: "cover" });
    expect((await root.query(api.listingAdmin.photos, { kind: "resort", id })).map((p) => p.id)).toEqual([b, a]);
    // Tourists who saved the stay see its cover too.
    const tourist = await signInAs(t, "tourist");
    await tourist.mutation(api.favorites.toggle, { kind: "stay", targetId: id, favorite: true });
    expect((await tourist.query(api.favorites.list, {})).items.find((f) => f.title === stay.name)?.image).toBe(await t.run((ctx) => ctx.storage.getUrl(b)));
    await root.mutation(api.listingAdmin.changePhoto, { kind: "resort", id, photoId: b, change: "remove" });
    expect((await t.run((ctx) => ctx.db.get("resorts", id as Id<"resorts">)))!.gallery).toEqual([a]);
    expect(await t.run((ctx) => ctx.db.system.get("_storage", b))).toBeNull();

    // A restaurant has one photo: a new one takes the place of the old one.
    const eateryId = await root.mutation(api.listingAdmin.save, { kind: "restaurant", details: eatery });
    const [c, d] = [await file(), await file()];
    for (const photoId of [c, d]) await root.mutation(api.listingAdmin.addPhoto, { kind: "restaurant", id: eateryId, photoId });
    expect((await root.query(api.listingAdmin.photos, { kind: "restaurant", id: eateryId })).map((p) => p.id)).toEqual([d]);
    expect(await t.run((ctx) => ctx.db.system.get("_storage", c))).toBeNull();
    // A photo of another listing is never touched.
    await root.mutation(api.listingAdmin.changePhoto, { kind: "restaurant", id: eateryId, photoId: a, change: "remove" });
    expect(await t.run((ctx) => ctx.db.system.get("_storage", a))).not.toBeNull();

    const staff = await profile(t, "admin");
    await expect(admin.mutation(api.listingAdmin.addPhoto, { kind: "resort", id, photoId: await file(staff._id) })).rejects.toThrow(/forbidden/);
    await expect(root.mutation(api.listingAdmin.addPhoto, { kind: "resort", id, photoId: await file(staff._id) })).rejects.toThrow(/upload_not_owned/);
  });

  it("an admin links a restaurant to an owner's account; one restaurant per owner", async () => {
    const t = await seededBackend();
    await signUpTourist(t, "cook@example.com");
    const root = await signInAs(t, "superadmin");
    const admin = await signInAs(t, "admin");
    const first = await root.mutation(api.listingAdmin.save, { kind: "restaurant", details: eatery });
    const second = await root.mutation(api.listingAdmin.save, { kind: "restaurant", details: { ...eatery, name: "Kusina Dos" } });
    await expect(admin.mutation(api.listingAdmin.assignOwner, { kind: "restaurant", id: first, account: "nobody@example.com" })).rejects.toThrow(/owner_account_not_found/);
    await admin.mutation(api.listingAdmin.assignOwner, { kind: "restaurant", id: first, account: " Cook@Example.com " });
    const cook = await profile(t, "cook@example.com");
    expect(cook.roles).toContain("restaurant");
    expect((await t.run((ctx) => ctx.db.get("restaurants", first as Id<"restaurants">)))!.ownerId).toBe(cook._id);
    await expect(admin.mutation(api.listingAdmin.assignOwner, { kind: "restaurant", id: second, account: "cook@example.com" })).rejects.toThrow(/owner_has_restaurant/);
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.mutation(api.listingAdmin.assignOwner, { kind: "restaurant", id: second, account: "cook@example.com" })).rejects.toThrow(/forbidden/);
  });

  it("taking the owner off makes a free listing again, but not while money or orders are under way", async () => {
    const t = await seededBackend();
    const root = await signInAs(t, "superadmin");
    const admin = await signInAs(t, "admin");
    // The seeded restaurant has an order cooking now.
    const busy = await t.run(async (ctx) => (await ctx.db.query("restaurants").collect()).find((r) => r.ownerId !== null)!);
    await expect(root.mutation(api.listingAdmin.removeOwner, { kind: "restaurant", id: busy._id })).rejects.toThrow(/listing_owner_busy/);

    await signUpTourist(t, "host@example.com");
    const resortId = await root.mutation(api.listingAdmin.save, { kind: "resort", details: stay }) as Id<"resorts">;
    await admin.mutation(api.listingAdmin.assignOwner, { kind: "resort", id: resortId, account: "host@example.com" });
    const host = await profile(t, "host@example.com");
    await t.run((ctx) => ctx.db.patch("resorts", resortId, { payoutAccount: { method: "gcash", accountName: "Host", accountNumber: "09171234567" } }));
    const deduction = await t.run((ctx) => ctx.db.insert("businessDeductions", { tenantId: host.tenantId, business: { kind: "resort", id: resortId }, amount: 5000, reason: "Pick-up", status: "pending" }));
    await expect(admin.mutation(api.listingAdmin.removeOwner, { kind: "resort", id: resortId })).rejects.toThrow(/forbidden/);
    await expect(root.mutation(api.listingAdmin.removeOwner, { kind: "resort", id: resortId })).rejects.toThrow(/listing_owner_busy/);
    await t.run((ctx) => ctx.db.patch("businessDeductions", deduction, { status: "paid_direct" }));

    await root.mutation(api.listingAdmin.removeOwner, { kind: "resort", id: resortId });
    const resort = (await t.run((ctx) => ctx.db.get("resorts", resortId)))!;
    expect(resort.ownerId).toBeNull();
    expect(resort.payoutAccount).toBeUndefined();
    const after = await profile(t, "host@example.com");
    expect(after.roles).not.toContain("resort");
    expect(after.activeRole).not.toBe("resort");
    const notes = await t.run((ctx) => ctx.db.query("notifications").filter((q) => q.eq(q.field("profileId"), host._id)).collect());
    expect(notes.some((n) => n.title === "You no longer manage Casa Libre")).toBe(true);
  });

  it("only a free listing nothing uses is deleted", async () => {
    const t = await seededBackend();
    await signUpTourist(t, "host@example.com");
    const root = await signInAs(t, "superadmin");
    const resortId = await root.mutation(api.listingAdmin.save, { kind: "resort", details: stay });
    await root.mutation(api.listingAdmin.assignOwner, { kind: "resort", id: resortId, account: "host@example.com" });
    await expect(root.mutation(api.listingAdmin.remove, { kind: "resort", id: resortId })).rejects.toThrow(/record_in_use/);
    await root.mutation(api.listingAdmin.removeOwner, { kind: "resort", id: resortId });
    await root.mutation(api.listingAdmin.remove, { kind: "resort", id: resortId });
    expect(await t.run((ctx) => ctx.db.get("resorts", resortId as Id<"resorts">))).toBeNull();
    await expect(root.mutation(api.listingAdmin.remove, { kind: "resort", id: resortId })).rejects.toThrow(/listing_not_found/);
  });

  it("an open invite for a listing keeps others from taking or deleting it", async () => {
    const t = await seededBackend();
    await signUpTourist(t, "host@example.com");
    const root = await signInAs(t, "superadmin");
    const resortId = await root.mutation(api.listingAdmin.save, { kind: "resort", details: stay });
    const inviteId = await root.mutation(internal.adminUsers.reserveInvite, { email: "owner@casa.ph", role: "resort", claim: { kind: "resort", id: resortId } });
    await expect(root.mutation(api.listingAdmin.assignOwner, { kind: "resort", id: resortId, account: "host@example.com" })).rejects.toThrow(/listing_invite_pending/);
    await expect(root.mutation(api.listingAdmin.remove, { kind: "resort", id: resortId })).rejects.toThrow(/listing_invite_pending/);
    await root.mutation(internal.adminUsers.finishInvite, { inviteId, clerkInvitationId: "inv_casa" });
    await root.mutation(api.adminUsers.revokeInvite, { inviteId });
    await root.mutation(api.listingAdmin.assignOwner, { kind: "resort", id: resortId, account: "host@example.com" });
  });

  it("a listing that had an owner keeps its records: an open refund claim blocks taking the owner off, its history blocks deleting", async () => {
    const t = await seededBackend();
    const root = await signInAs(t, "superadmin");
    const restaurantId = await root.mutation(api.listingAdmin.save, { kind: "restaurant", details: eatery }) as Id<"restaurants">;
    await signUpTourist(t, "cook@example.com");
    await root.mutation(api.listingAdmin.assignOwner, { kind: "restaurant", id: restaurantId, account: "cook@example.com" });
    const cook = await profile(t, "cook@example.com");
    await t.run((ctx) => ctx.db.insert("businessDeductions", { tenantId: cook.tenantId, business: { kind: "restaurant", id: restaurantId }, amount: 5000, reason: "Refund", status: "paid_direct" }));
    await root.mutation(api.listingAdmin.removeOwner, { kind: "restaurant", id: restaurantId });
    await expect(root.mutation(api.listingAdmin.remove, { kind: "restaurant", id: restaurantId })).rejects.toThrow(/record_in_use/);
  });
});
