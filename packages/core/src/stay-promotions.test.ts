import { describe, expect, it } from "vitest";
import { priceStay } from "./restaurants";

describe("room promotion pricing", () => {
  it("applies the largest eligible discount and caps fixed discounts at the stay total", () => {
    const base = { nightlyRate: 10000, checkIn: "2026-12-10", checkOut: "2026-12-12", roomId: "room-a" };
    const dates = { from: "2026-12-01", through: "2026-12-31" };
    const promos = [
      { id: "1", name: "All rooms", percent: 25, ...dates },
      { id: "2", name: "Specific room", percent: 0, flatAmount: 9000, roomId: "room-a", ...dates },
      { id: "3", name: "Other room", percent: 0, flatAmount: 30000, roomId: "room-b", ...dates },
    ];
    expect(priceStay({ ...base, promos })).toMatchObject({ total: 11000, discount: 9000, promoName: "Specific room" });
    expect(priceStay({ ...base, roomId: "room-b", promos })).toMatchObject({ total: 0, discount: 20000, promoName: "Other room" });
    expect(priceStay({ ...base, roomId: "room-c", promos })).toMatchObject({ total: 15000, discount: 5000, promoName: "All rooms" });
  });
});
