import { describe, expect, it } from "vitest";

import { STAY_LOOKS, stayLook } from "./stayLook";

describe("placeholder of a stay without a photo", () => {
  it("follows the kind of place, with inns apart from hotels", () => {
    expect(stayLook("resort", "AMS Beach Resort").kind).toBe("resort");
    expect(stayLook("hotel", "Grand Hotel").kind).toBe("hotel");
    expect(stayLook("hotel", "Los Ecijano's Inn").kind).toBe("inn");
    expect(stayLook("hotel", "Casa Almarenzo Bed & Breakfast").kind).toBe("inn");
    expect(stayLook("hotel", "Innova Hotel").kind).toBe("hotel");
    expect(stayLook("transient", "De Vera's Transient Inn").kind).toBe("transient");
  });
  it("keeps the same colors for the same place and uses all of them across places", () => {
    const names = ["AMS Beach Resort", "Punta Riviera Resort", "SCL Garden Resort", "Cocos Beach Resort", "Mia Al Mar Resort", "Gerlita Beach Resort", "Kokopeli Beach Resort", "El Pescador Resort Hotel", "Sundowners Vacation Villas", "Villa Soledad Beach Resort"];
    const versions = names.map((n) => stayLook("resort", n).version);
    expect(names.map((n) => stayLook("resort", n).version)).toEqual(versions);
    expect(new Set(versions).size).toBe(STAY_LOOKS);
  });
});
