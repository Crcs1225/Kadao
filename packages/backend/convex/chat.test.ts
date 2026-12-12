import { CHAT_CLOSE_AFTER_MS, CHAT_RETENTION_MS } from "@kadao/core";
import { expect, it, vi } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";

it("shares a booking conversation only with its customer and assigned owner", async () => {
  const db = await seededBackend();
  const customer = await signInAs(db, "tourist");
  const owner = await signInAs(db, "restaurant");
  const unrelated = await signInAs(db, "guide01");
  const order = await db.run(async (ctx) => {
    const profile = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
    const row = (await ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", profile._id)).first())!;
    // Chat is open while the order is in progress.
    await ctx.db.patch("restaurantOrders", row._id, { status: "confirmed" });
    return row;
  });
  const subject = { kind: "order" as const, id: order._id };
  const initial = { subject, clientId: "demo-message-1", text: "Is pickup at the counter?" };
  expect(await customer.query(api.chat.details, { subject })).toMatchObject({
    listing: { kind: "restaurant", id: order.restaurantId },
  });
  expect(await owner.query(api.chat.details, { subject })).toMatchObject({ listing: null });
  expect(await unrelated.query(api.chat.details, { subject })).toBeNull();
  await expect(unrelated.mutation(api.chat.send, initial)).rejects.toThrow(/chat_unavailable/);
  const id = await customer.mutation(api.chat.send, initial);
  expect(await customer.mutation(api.chat.send, initial)).toBe(id);
  expect(await owner.query(api.chat.inbox, {})).toEqual([expect.objectContaining({ unread: true, preview: initial.text })]);
  // Your own message is never unread for you.
  expect(await customer.query(api.chat.inbox, {})).toEqual([expect.objectContaining({ unread: false, preview: initial.text })]);
  await owner.mutation(api.chat.markRead, { subject, messageId: id });
  expect(await owner.query(api.chat.inbox, {})).toEqual([expect.objectContaining({ unread: false })]);
  const reply = await owner.mutation(api.chat.send, { subject, clientId: "demo-message-2", text: "Yes, see you there.", replyTo: id });
  await customer.mutation(api.chat.react, { subject, messageId: reply, reaction: "👍" });
  const paginationOpts = { numItems: 10, cursor: null };
  expect((await customer.query(api.chat.messages, { subject, paginationOpts })).page).toEqual([
    expect.objectContaining({ text: "Yes, see you there.", quote: initial.text, reaction: "👍" }),
    expect.objectContaining({ id, mine: true, text: initial.text }),
  ]);
  expect((await unrelated.query(api.chat.messages, { subject, paginationOpts })).page).toEqual([]);
  await expect(owner.mutation(api.chat.remove, { subject, messageId: id })).rejects.toThrow(/chat_unavailable/);
  await customer.mutation(api.chat.remove, { subject, messageId: id });
  expect((await owner.query(api.chat.messages, { subject, paginationOpts })).page).toEqual([
    expect.objectContaining({ quote: "Message removed" }),
    expect.objectContaining({ removed: true, text: "" }),
  ]);
  const bytes = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10).buffer;
  const photo = await customer.action(api.media.upload, { purpose: "chat_photo", mime: "image/png", bytes });
  const attachment = { type: "photo" as const, id: photo };
  await expect(owner.mutation(api.chat.send, { subject, clientId: "demo-photo-1", text: "", attachment })).rejects.toThrow(/upload_not_owned/);
  await customer.mutation(api.chat.send, { subject, clientId: "demo-photo-1", text: "", attachment });
  expect((await owner.query(api.chat.messages, { subject, paginationOpts })).page[0]).toMatchObject({
    attachment: { type: "photo", url: expect.any(String) },
  });
  expect(await customer.query(api.chat.inbox, {})).toEqual([expect.objectContaining({ preview: "Photo" })]);
});

it("answers unavailable for a malformed deep-link id instead of failing validation", async () => {
  const db = await seededBackend();
  const customer = await signInAs(db, "tourist");
  expect(await customer.query(api.chat.details, { subject: { kind: "stay", id: "x" } })).toBeNull();
  expect((await customer.query(api.chat.messages, { subject: { kind: "order", id: "not-an-id" }, paginationOpts: { numItems: 5, cursor: null } })).page).toEqual([]);
});

it("closes the chat 24 hours after the order is served and for unpaid orders, on the server", async () => {
  const db = await seededBackend();
  const customer = await signInAs(db, "tourist");
  const order = await db.run(async (ctx) => {
    const profile = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
    const row = (await ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", profile._id)).first())!;
    await ctx.db.patch("restaurantOrders", row._id, { status: "pending_payment" });
    return row;
  });
  const subject = { kind: "order" as const, id: order._id };
  const message = (clientId: string) => ({ subject, clientId, text: "Hello" });
  await expect(customer.mutation(api.chat.send, message("unpaid-1"))).rejects.toThrow(/chat_closed/);
  expect(await customer.query(api.chat.details, { subject })).toMatchObject({ closesAt: 0 });

  const servedAt = Date.now() - CHAT_CLOSE_AFTER_MS + 60_000;
  await db.run((ctx) => ctx.db.patch("restaurantOrders", order._id, { status: "served", phaseAt: { served: servedAt } }));
  await customer.mutation(api.chat.send, message("served-1"));
  expect(await customer.query(api.chat.details, { subject })).toMatchObject({ closesAt: servedAt + CHAT_CLOSE_AFTER_MS });

  await db.run((ctx) => ctx.db.patch("restaurantOrders", order._id, { phaseAt: { served: servedAt - 120_000 } }));
  await expect(customer.mutation(api.chat.send, message("served-2"))).rejects.toThrow(/chat_closed/);
  // A retry of a message that was stored before the chat closed still succeeds.
  await expect(customer.mutation(api.chat.send, message("served-1"))).resolves.toBeTruthy();
});

it("routes a mobile account request to admins and returns the answer to the requester", async () => {
  const db = await seededBackend();
  const driver = await signInAs(db, "driver01");
  const admin = await signInAs(db, "admin");
  const tourist = await signInAs(db, "tourist");
  const input = { topic: "Driver credentials", details: "I need help updating my verification record." };
  const requestId = await driver.mutation(api.accountRequests.submit, input);
  expect(await tourist.query(api.accountRequests.mine, {})).toBeNull();
  await expect(tourist.query(api.accountRequests.queue, { paginationOpts: { numItems: 10, cursor: null } })).rejects.toThrow(/forbidden/);
  const queue = await admin.query(api.accountRequests.queue, { paginationOpts: { numItems: 10, cursor: null } });
  expect(queue.page).toEqual([expect.objectContaining({ _id: requestId, status: "open" })]);
  await expect(driver.mutation(api.accountRequests.submit, input)).rejects.toThrow(/account_request_open/);
  await admin.mutation(api.accountRequests.resolve, { requestId, response: "Bring your updated document to the terminal for review." });
  expect(await driver.query(api.accountRequests.mine, {})).toMatchObject({
    status: "resolved", response: "Bring your updated document to the terminal for review.",
  });
  expect((await admin.query(api.accountRequests.queue, { paginationOpts: { numItems: 10, cursor: null } })).page).toEqual([]);
});

it("deletes chat messages, their files and empty threads after 90 days", async () => {
  const db = await seededBackend();
  const customer = await signInAs(db, "tourist");
  const order = await db.run(async (ctx) => {
    const profile = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
    const row = (await ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", profile._id)).first())!;
    await ctx.db.patch("restaurantOrders", row._id, { status: "confirmed" });
    return row;
  });
  const subject = { kind: "order" as const, id: order._id };
  await customer.mutation(api.chat.send, { subject, clientId: "old-1", text: "Old message" });
  await db.mutation(internal.chat.purgeExpired, {});
  expect(await db.run((ctx) => ctx.db.query("chatMessages").collect())).toHaveLength(1);

  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.now() + CHAT_RETENTION_MS + 60_000);
  await db.mutation(internal.chat.purgeExpired, {});
  vi.useRealTimers();
  expect(await db.run((ctx) => ctx.db.query("chatMessages").collect())).toHaveLength(0);
  expect(await db.run((ctx) => ctx.db.query("chatThreads").collect())).toHaveLength(0);
});
