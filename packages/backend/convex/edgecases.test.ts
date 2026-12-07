import { pesos } from "@kadao/core";
import { describe, expect, it, vi } from "vitest";

import { manilaAt, seededBackend, signInAs, signUpTourist } from "../test/helpers";
import { api, internal } from "./_generated/api";

const ride = { destinationSlug: "patar", pickup: "Poblacion TODA Terminal", pickupAt: null };

describe("seed", () => {
  it("BUG-01 re-seeding with force keeps exactly one tenant", async () => {
    const t = await seededBackend();
    await t.mutation(internal.seed.run, { force: true });
    const tenants = await t.run((ctx) => ctx.db.query("tenants").collect());
    expect(tenants).toHaveLength(1);
    await expect(t.query(api.catalog.spots, { tenantSlug: "bolinao" })).resolves.toHaveLength(6);
  });
});

describe("demo accounts", () => {
  it("lets only an admin provision a username-linked driver pending verification", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const driver = await signInAs(t, "driver01");
    const account = {
      username: "New_Driver", password: "Patar-starter-42", name: "New Driver",
      licenseNo: "N01-23-456789", registrationNo: "OR 1234567", plate: "BLN 1400", vehicle: "tricycle" as const, hasSmartphone: false,
    };

    await expect(driver.mutation(api.admin.createDriverAccount, account)).rejects.toThrow(/forbidden/);
    await expect(admin.mutation(api.admin.createDriverAccount, { ...account, username: "driver03" })).rejects.toThrow(/driver_username_taken/);
    const id = await admin.mutation(api.admin.createDriverAccount, account);
    await expect(admin.mutation(api.admin.createDriverAccount, account)).rejects.toThrow(/driver_username_taken/);
    const created = await signInAs(t, "new_driver", account.password);
    await expect(created.query(api.me.profile, {})).resolves.toMatchObject({ activeRole: "driver", roles: ["driver"] });
    expect(await t.run((ctx) => ctx.db.get("drivers", id))).toMatchObject({ status: "pending", hasSmartphone: false });
  });

  it("BUG-02 seeded role usernames cannot be claimed by a stranger's sign-up", async () => {
    const t = await seededBackend();
    await t.action(internal.seed.demoAccounts, { usernames: ["admin"] });
    const r = await t.mutation(internal.auth.provisionUsernameAccount, { username: "admin", password: "attacker-password-123" });
    expect(r.status === "error" && r.userError.error).toBe("USERNAME_TAKEN");
  });

  it("a demo account signs in with the demo password and gets its seeded role", async () => {
    const t = await seededBackend();
    await t.action(internal.seed.demoAccounts, { usernames: ["admin"] });
    const admin = await signInAs(t, "admin");
    expect(await admin.query(api.me.profile, {})).toMatchObject({ activeRole: "admin" });
  });

  it("BUG-02b even before demo accounts exist, signing up as a seeded username never links its profile", async () => {
    const t = await seededBackend();
    const r = await t.mutation(internal.auth.provisionUsernameAccount, { username: "admin", password: "attacker-password-123" });
    if (r.status !== "complete") throw new Error("sign-up failed");
    const { sessionIdentity } = await import("@convex-dev/auth/test");
    const attacker = t.withIdentity(sessionIdentity(r.tokens));
    await expect(attacker.mutation(api.me.ensureProfile, {})).rejects.toThrow(/profile_reserved/);
    expect(await attacker.query(api.me.profile, {})).toBeNull();
  });

  it("BUG-02c demoAccounts never links an account someone else created with their own password", async () => {
    const t = await seededBackend();
    await t.mutation(internal.auth.provisionUsernameAccount, { username: "driver03", password: "stranger-password-123" });
    await expect(t.action(internal.seed.demoAccounts, { usernames: ["driver03"] })).resolves.toMatchObject({ conflicts: ["driver03"] });
    const p = await t.run((ctx) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "driver03")).unique());
    expect(p!.userId).toBeNull();
  });

  it("ensureProfile is idempotent", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const a = await tourist.mutation(api.me.ensureProfile, {});
    const b = await tourist.mutation(api.me.ensureProfile, {});
    expect(a).toBe(b);
  });
});

describe("signed-out safety", () => {
  it("BUG-03 list queries return empty results instead of throwing when signed out", async () => {
    const t = await seededBackend();
    await expect(t.query(api.bookings.mine, {})).resolves.toEqual([]);
    await expect(t.query(api.bookings.creditBalance, {})).resolves.toBe(0);
    await expect(t.query(api.notifications.mine, {})).resolves.toEqual([]);
  });
});

describe("booking validation", () => {
  it("rejects an empty or overly long pickup", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.mutation(internal.bookings.createRide, { ...ride, pickup: "   " })).rejects.toThrow(/invalid_pickup/);
    await expect(tourist.mutation(internal.bookings.createRide, { ...ride, pickup: "x".repeat(121) })).rejects.toThrow(/invalid_pickup/);
  });

  it("rejects a destination not on the fare table", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.mutation(internal.bookings.createRide, { ...ride, destinationSlug: "manila" })).rejects.toThrow(/unknown_destination/);
  });

  it("accepts tomorrow 9:00 AM Manila and rejects a pickup in the past", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.mutation(internal.bookings.createRide, { ...ride, pickupAt: manilaAt(1, 9) })).resolves.toBeTruthy();
    await expect(tourist.mutation(internal.bookings.createRide, { ...ride, pickupAt: Date.now() - 3600_000 })).rejects.toThrow(/advance_booking_unavailable/);
  });

  it("a suspended tourist cannot book", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await t.run(async (ctx) => {
      const p = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique();
      await ctx.db.patch("profiles", p!._id, { suspended: true });
    });
    await expect(tourist.mutation(internal.bookings.createRide, ride)).rejects.toThrow(/suspended/);
  });

  it("BUG-04 limits unpaid bookings per tourist (anti-spam)", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    for (let i = 0; i < 3; i++) await tourist.mutation(internal.bookings.createRide, ride);
    await expect(tourist.mutation(internal.bookings.createRide, ride)).rejects.toThrow(/too_many_unpaid/);
  });

  it("BUG-05 trip codes are unique among bookings", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const realRandom = Math.random;
    Math.random = () => 0; // force the same code every time
    try {
      const a = await tourist.mutation(internal.bookings.createRide, ride);
      const b = await tourist.mutation(internal.bookings.createRide, ride);
      const [ca, cb] = await Promise.all([a, b].map(async (id) => (await tourist.query(api.bookings.get, { bookingId: id })).tripCode));
      expect(ca).not.toBe(cb);
    } finally {
      Math.random = realRandom;
    }
  });
});

describe("payments and credit", () => {
  it("a booking cannot be paid twice", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const id = await tourist.mutation(internal.bookings.createRide, ride);
    await tourist.mutation(api.bookings.payBookingFee, { bookingId: id, method: "gcash" });
    await expect(tourist.mutation(api.bookings.payBookingFee, { bookingId: id, method: "gcash" })).rejects.toThrow(/already_paid/);
  });

  it("nobody can pay or cancel someone else's booking", async () => {
    const t = await seededBackend();
    const alice = await signInAs(t, "tourist");
    const bob = await signUpTourist(t, "bob@example.com");
    const id = await alice.mutation(internal.bookings.createRide, ride);
    await expect(bob.mutation(api.bookings.payBookingFee, { bookingId: id, method: "gcash" })).rejects.toThrow(/booking_not_found/);
    await expect(bob.mutation(api.bookings.cancel, { bookingId: id })).rejects.toThrow(/booking_not_found/);
  });

  it("cancelling an unpaid booking refunds nothing; cancelling twice is rejected and never refunds twice", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const unpaid = await tourist.mutation(internal.bookings.createRide, ride);
    expect(await tourist.mutation(api.bookings.cancel, { bookingId: unpaid })).toMatchObject({ credited: 0, toMethod: 0 });

    const paid = await tourist.mutation(internal.bookings.createRide, ride);
    await tourist.mutation(api.bookings.payBookingFee, { bookingId: paid, method: "gcash" });
    // Decided 2026-12-06: a GCash fee goes back to GCash, not to credit.
    expect(await tourist.mutation(api.bookings.cancel, { bookingId: paid })).toMatchObject({ credited: 0, toMethod: pesos(10), method: "gcash", message: "₱10 goes back to your GCash." });
    await expect(tourist.mutation(api.bookings.cancel, { bookingId: paid })).rejects.toThrow(/cannot_cancel/);
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(0);
  });

  it("the tourist may take the refund as Kadao credit instead", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const paid = await tourist.mutation(internal.bookings.createRide, ride);
    await tourist.mutation(api.bookings.payBookingFee, { bookingId: paid, method: "maya" });
    expect(await tourist.mutation(api.bookings.cancel, { bookingId: paid, refundTo: "credit" })).toMatchObject({ credited: pesos(10), toMethod: 0 });
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(pesos(10));
  });

  it("partial credit covers part of the fee and the rest is charged", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await t.run(async (ctx) => {
      const p = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique();
      await ctx.db.insert("ledgerEntries", { tenantId: p!.tenantId, profileId: p!._id, kind: "credit_promo", amount: pesos(4), ref: "promo-test" });
    });
    const id = await tourist.mutation(internal.bookings.createRide, ride);
    expect(await tourist.mutation(api.bookings.payBookingFee, { bookingId: id, method: "maya" })).toMatchObject({ charged: pesos(6), creditApplied: pesos(4) });
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(0);
  });

  it("a failed payment never touches credit", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const first = await tourist.mutation(internal.bookings.createRide, ride);
    await tourist.mutation(api.bookings.payBookingFee, { bookingId: first, method: "gcash" });
    await tourist.mutation(api.bookings.cancel, { bookingId: first, refundTo: "credit" }); // ₱10 credit
    await t.run(async (ctx) => {
      const p = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique();
      await ctx.db.insert("ledgerEntries", { tenantId: p!.tenantId, profileId: p!._id, kind: "debit_checkout", amount: pesos(5), ref: "spent" });
    }); // ₱5 left, so ₱5 must be charged
    const second = await tourist.mutation(internal.bookings.createRide, ride);
    expect(await tourist.mutation(api.bookings.payBookingFee, { bookingId: second, method: "gcash", simulateFailure: true })).toEqual({ status: "failed" });
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(pesos(5));
  });
});

describe("notifications", () => {
  it("paying creates a booking notification; others cannot mark it read", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const bob = await signUpTourist(t, "bob@example.com");
    const id = await tourist.mutation(internal.bookings.createRide, ride);
    await tourist.mutation(api.bookings.payBookingFee, { bookingId: id, method: "gcash" });
    const mine = await tourist.query(api.notifications.mine, {});
    const n = mine.find((x) => x.bookingId === id)!;
    expect(n).toMatchObject({ type: "booking", read: false });
    await expect(bob.mutation(api.notifications.markRead, { notificationId: n._id })).rejects.toThrow(/not_found/);
    await tourist.mutation(api.notifications.markAllRead, {});
    expect((await tourist.query(api.notifications.mine, {})).every((x) => x.read)).toBe(true);
  });
});

describe("versioned fares", () => {
  it("ignores unapproved drafts and switches to an approved version on its effective date", async () => {
    const t = await seededBackend();
    await t.run(async (ctx) => {
      const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", "bolinao")).unique();
      const v1 = await ctx.db.query("fareTables").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenant!._id)).first();
      const bump = (fare: number) => v1!.entries.map((e) => ({ ...e, fare }));
      await ctx.db.insert("fareTables", { tenantId: tenant!._id, version: 2, effectiveFrom: "2027-01-01", lguApprovalRef: "ORD-2", entries: bump(pesos(70)) });
      await ctx.db.insert("fareTables", { tenantId: tenant!._id, version: 3, effectiveFrom: "2026-12-01", lguApprovalRef: null, entries: bump(pesos(999)) });
    });
    const q = (onDate: string) => t.query(api.catalog.rideQuote, { tenantSlug: "bolinao", onDate, destinationSlug: "patar" });
    expect(await q("2026-12-15")).toMatchObject({ fare: pesos(50), fareTableVersion: 1 });
    expect(await q("2027-01-02")).toMatchObject({ fare: pesos(70), fareTableVersion: 2 });
  });

  it("advance quotes include the 30% deposit", async () => {
    const t = await seededBackend();
    const q = await t.query(api.catalog.rideQuote, { tenantSlug: "bolinao", onDate: "2026-12-01", destinationSlug: "patar", advance: true });
    expect(q.deposit).toBe(pesos(18));
  });
});

describe("hosted demo: privileged logins never use the shared password", () => {
  it("admin, super admin and LGU demo logins are skipped without DEMO_STAFF_PASSWORD and never accept the shared one", async () => {
    vi.stubEnv("DEMO_STAFF_PASSWORD", undefined);
    try {
      const t = await seededBackend();
      const r = await t.action(internal.seed.demoAccounts, { usernames: ["admin", "superadmin", "lgu", "driver01"] });
      expect(r.skipped).toEqual(["admin", "superadmin", "lgu"]);
      expect(r.created).toBe(1);
      for (const username of ["admin", "superadmin", "lgu"]) {
        const signIn = await t.mutation(api.auth.signInWithUsernamePassword, { username, password: "Bolinao-Demo-2026" });
        expect(signIn.status).toBe("error");
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
