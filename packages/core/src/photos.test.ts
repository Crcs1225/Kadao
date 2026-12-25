import { describe, expect, it } from "vitest";

import { sentSize } from "./photos";

describe("sentSize", () => {
  it("shrinks the longest side to 1920 and keeps the shape", () => {
    expect(sentSize(4000, 3000)).toEqual({ width: 1920, height: 1440 });
    expect(sentSize(3000, 4000)).toEqual({ width: 1440, height: 1920 });
  });
  it("never enlarges a small photo or loses a thin one", () => {
    expect(sentSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(sentSize(20000, 3)).toEqual({ width: 1920, height: 1 });
  });
});
