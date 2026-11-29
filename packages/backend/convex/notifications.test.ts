import { expect, it, vi } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";

it("paginates a tourist's history and marks more than one batch as read", async () => {
  vi.useFakeTimers();
  try {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const profile = await tourist.query(api.me.profile, {});
    await t.run(async (ctx) => {
      const me = await ctx.db.get("profiles", profile!._id);
      await Promise.all(Array.from({ length: 205 }, (_, i) => ctx.db.insert("notifications", {
        tenantId: me!.tenantId, profileId: me!._id, type: "system", title: `Update ${i}`,
        body: "Demo update", bookingId: null, read: false,
      })));
    });
    const first = await tourist.query(api.notifications.page, { unreadOnly: false, paginationOpts: { numItems: 20, cursor: null } });
    const next = await tourist.query(api.notifications.page, { unreadOnly: false, paginationOpts: { numItems: 20, cursor: first.continueCursor } });
    expect(first.page).toHaveLength(20);
    expect(next.page).toHaveLength(20);
    expect(next.page.every((notice) => !first.page.some((row) => row._id === notice._id))).toBe(true);
    expect(await tourist.query(api.notifications.unreadCount, {})).toBe(100);
    await tourist.mutation(api.notifications.markAllRead, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await tourist.query(api.notifications.unreadCount, {})).toBe(0);
    const read = await tourist.query(api.notifications.page, { unreadOnly: false, paginationOpts: { numItems: 20, cursor: null } });
    expect(read.page.map((notice) => notice._id)).toEqual(first.page.map((notice) => notice._id));
    expect(read.page.every((notice) => notice.read)).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});
