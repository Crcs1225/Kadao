import resendComponent from "@convex-dev/resend/test";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend as seeded, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";

/** "Notify me" for coming-soon services (decided 2026-12-14). */

async function seededBackend() {
  const t = await seeded();
  resendComponent.register(t);
  return t;
}
type T = Awaited<ReturnType<typeof seededBackend>>;

const join = (email: string, extra: { consent?: boolean; service?: "rentals" | "entertainment" } = {}) =>
  ({ tenantSlug: "bolinao", service: extra.service ?? "rentals", email, consent: extra.consent ?? true });
const rows = (t: T) => t.run((ctx) => ctx.db.query("serviceWaitlist").collect());
const mails = (t: T) => t.run((ctx) => ctx.db.query("emailLog").collect());

describe("notify me", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("says sign-ups are not open, not that the day is full, when email is not set up", async () => {
    const t = await seededBackend();
    vi.stubEnv("RESEND_API_KEY", undefined);
    await expect(t.mutation(api.serviceWaitlist.join, join("ana@gmail.com"))).rejects.toThrow(/waitlist_unavailable/);
    expect(await rows(t)).toHaveLength(0);
  });

  it("needs consent and a real email, sends one confirm email, and does not resend on a repeat", async () => {
    const t = await seededBackend();
    await expect(t.mutation(api.serviceWaitlist.join, join("ana@gmail.com", { consent: false }))).rejects.toThrow(/waitlist_consent/);
    await expect(t.mutation(api.serviceWaitlist.join, join("not-an-email"))).rejects.toThrow(/invalid_details/);
    await expect(t.mutation(api.serviceWaitlist.join, join("ana@example.com"))).rejects.toThrow(/invalid_details/);

    expect(await t.mutation(api.serviceWaitlist.join, join(" Ana@Gmail.com "))).toEqual({ ok: true, already: false });
    expect(await t.mutation(api.serviceWaitlist.join, join("ana@gmail.com"))).toEqual({ ok: true, already: true });
    const [row] = await rows(t);
    expect(row).toMatchObject({ email: "ana@gmail.com", service: "rentals" });
    expect(row?.confirmedAt).toBeUndefined();
    const sent = await mails(t);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ kind: "notice", to: "ana@gmail.com" });

    // A bot that fills the hidden field is dropped quietly.
    expect(await t.mutation(api.serviceWaitlist.join, { ...join("bot@gmail.com"), website: "x" })).toEqual({ ok: true, already: false });
    expect(await rows(t)).toHaveLength(1);
  });

  it("caps confirm emails at 20 a day per town", async () => {
    const t = await seededBackend();
    for (let i = 0; i < 20; i += 1) await t.mutation(api.serviceWaitlist.join, join(`p${i}@gmail.com`));
    await expect(t.mutation(api.serviceWaitlist.join, join("late@gmail.com"))).rejects.toThrow(/waitlist_busy/);
    expect(await rows(t)).toHaveLength(20);
  });

  it("confirms and removes by link; admins see counts only; only a super admin starts the launch email", async () => {
    const t = await seededBackend();
    await t.mutation(api.serviceWaitlist.join, join("ana@gmail.com"));
    await t.mutation(api.serviceWaitlist.join, join("ben@gmail.com"));
    await t.mutation(api.serviceWaitlist.join, join("cy@gmail.com", { service: "entertainment" }));
    const [ana, ben] = await rows(t);
    expect(await t.mutation(api.serviceWaitlist.confirm, { token: ana!.token })).toBe("rentals");
    expect(await t.mutation(api.serviceWaitlist.confirm, { token: "nope" })).toBeNull();
    expect(await t.mutation(api.serviceWaitlist.remove, { token: ben!.token })).toBe("rentals");
    expect(await rows(t)).toHaveLength(2);

    const admin = await signInAs(t, "admin");
    const view = await admin.query(api.serviceWaitlist.counts, {});
    expect(view.services.map((s) => [s.service, s.waiting])).toEqual([["rentals", 1], ["entertainment", 0]]);
    expect(JSON.stringify(view)).not.toContain("gmail");
    await expect(admin.mutation(api.serviceWaitlist.startLaunch, { service: "rentals" })).rejects.toThrow(/forbidden/);

    const root = await signInAs(t, "superadmin");
    await root.mutation(api.serviceWaitlist.startLaunch, { service: "rentals" });
    await t.mutation(internal.serviceWaitlist.sendLaunchBatch, {});
    const left = await rows(t);
    expect(left.map((r) => r.service)).toEqual(["entertainment"]);
    expect((await mails(t)).filter((m) => m.subject === "Rentals is now open on Kadao").map((m) => m.to)).toEqual(["ana@gmail.com"]);
    expect((await root.query(api.serviceWaitlist.counts, {})).services[0]?.launch).toMatchObject({ sent: 1, done: true });
  });

  it("deletes unconfirmed addresses after 7 days", async () => {
    const t = await seededBackend();
    await t.mutation(api.serviceWaitlist.join, join("ana@gmail.com"));
    await t.mutation(api.serviceWaitlist.join, join("ben@gmail.com"));
    const [ana, ben] = await rows(t);
    const old = Date.now() - 8 * 86_400_000;
    await t.run(async (ctx) => {
      await ctx.db.patch("serviceWaitlist", ana!._id, { createdAt: old });
      await ctx.db.patch("serviceWaitlist", ben!._id, { createdAt: old, confirmedAt: old });
    });
    await t.mutation(internal.serviceWaitlist.purge, {});
    expect((await rows(t)).map((r) => r.email)).toEqual(["ben@gmail.com"]);
  });
});
