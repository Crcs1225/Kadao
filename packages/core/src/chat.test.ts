import { describe, expect, it } from "vitest";

import { CHAT_CLOSE_AFTER_MS, chatClosesAt, chatIsOpen, localDayEndMs } from "./chat";

describe("booking chat window", () => {
  const checkOutEnd = localDayEndMs("2026-12-20")!;

  it("ends the Manila day at 16:00 UTC", () => {
    expect(new Date(checkOutEnd).toISOString()).toBe("2026-12-20T16:00:00.000Z");
    expect(localDayEndMs("20-12-2026")).toBeNull();
  });

  it("stays open for requests and closes 24 h after a confirmed stay checks out", () => {
    expect(chatClosesAt({ kind: "stay", status: "requested", checkOut: "2026-12-20" })).toBeNull();
    const stay = { kind: "stay", status: "confirmed", checkOut: "2026-12-20" } as const;
    expect(chatClosesAt(stay)).toBe(checkOutEnd + CHAT_CLOSE_AFTER_MS);
    expect(chatIsOpen(stay, checkOutEnd + CHAT_CLOSE_AFTER_MS - 1)).toBe(true);
    expect(chatIsOpen(stay, checkOutEnd + CHAT_CLOSE_AFTER_MS)).toBe(false);
  });

  it("uses the completion time when the business closed the booking early", () => {
    expect(chatClosesAt({ kind: "event", status: "accepted", date: "2026-12-20", completedAt: 1_000 })).toBe(1_000 + CHAT_CLOSE_AFTER_MS);
    expect(chatClosesAt({ kind: "order", status: "served", date: "2026-12-20", servedAt: 5 })).toBe(5 + CHAT_CLOSE_AFTER_MS);
  });

  it("never opens for unpaid, declined or cancelled bookings", () => {
    expect(chatIsOpen({ kind: "order", status: "pending_payment", date: "2026-12-20" }, 0)).toBe(false);
    expect(chatIsOpen({ kind: "stay", status: "cancelled", checkOut: "2026-12-20" }, 0)).toBe(false);
    expect(chatIsOpen({ kind: "event", status: "declined", date: "2026-12-20" }, 0)).toBe(false);
    expect(chatIsOpen({ kind: "order", status: "cooking", date: "2026-12-20" }, Number.MAX_SAFE_INTEGER)).toBe(true);
  });
});
