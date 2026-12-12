/**
 * Booking chat rules (decision 2026-12-09): chat lives inside a booking, closes 24 h after the
 * booking ends, and messages are deleted after 90 days.
 */
export const CHAT_CLOSE_AFTER_MS = 24 * 60 * 60 * 1000;
export const CHAT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
export const CHAT_TYPING_MS = 5_000;

/** Tenant-local "YYYY-MM-DD" → the instant that day ends (Asia/Manila, UTC+8, no DST). */
export function localDayEndMs(date: string, offsetMs = 8 * 60 * 60 * 1000): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const start = Date.parse(`${date}T00:00:00Z`);
  return Number.isNaN(start) ? null : start + 24 * 60 * 60 * 1000 - offsetMs;
}

export type ChatBooking =
  | { kind: "stay"; status: "requested" | "confirmed" | "declined" | "inquiry" | "cancelled"; checkOut: string; completedAt?: number }
  | { kind: "order"; status: string; date: string; servedAt?: number }
  | { kind: "event"; status: "requested" | "accepted" | "declined" | "cancelled"; date: string; completedAt?: number };

/**
 * When the chat stops accepting new messages, `null` while the booking is still open-ended,
 * or `0` when it never opens (for example an unpaid or declined order).
 */
export function chatClosesAt(booking: ChatBooking): number | null {
  if (booking.kind === "stay") {
    if (booking.status === "declined" || booking.status === "cancelled") return 0;
    if (booking.status !== "confirmed") return null;
    const end = booking.completedAt ?? localDayEndMs(booking.checkOut);
    return end === null ? null : end + CHAT_CLOSE_AFTER_MS;
  }
  if (booking.kind === "order") {
    if (["pending_payment", "declined", "expired", "cancelled", "no_show"].includes(booking.status)) return 0;
    const end = booking.status === "served" ? booking.servedAt ?? localDayEndMs(booking.date) : null;
    return end === null ? null : end + CHAT_CLOSE_AFTER_MS;
  }
  if (booking.status === "declined" || booking.status === "cancelled") return 0;
  if (booking.status !== "accepted") return null;
  const end = booking.completedAt ?? localDayEndMs(booking.date);
  return end === null ? null : end + CHAT_CLOSE_AFTER_MS;
}

export function chatIsOpen(booking: ChatBooking, now: number): boolean {
  const closesAt = chatClosesAt(booking);
  return closesAt === null || now < closesAt;
}
