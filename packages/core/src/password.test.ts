import { describe, expect, it } from "vitest";

import { checkPassword, PASSWORD_MIN_LENGTH } from "./password";

const ctx = { email: "maria.santos@example.com", name: "Maria Santos" };

describe("checkPassword", () => {
  it("empty input shows the rules but no strength", () => {
    expect(checkPassword("")).toMatchObject({ score: 0, label: "", acceptable: false });
  });
  it(`needs at least ${PASSWORD_MIN_LENGTH} characters`, () => {
    expect(checkPassword("Short1!").acceptable).toBe(false);
    expect(checkPassword("Tricycle-77").acceptable).toBe(true);
  });
  it("counts characters, not UTF-16 units (emoji count once)", () => {
    expect(checkPassword("🌴🌴🌴🌴🌴🌴🌴🌴🌴").acceptable).toBe(false);
    expect(checkPassword("🌴🌴🌴🌴🌴🌴🌴🌴🌴🌴").acceptable).toBe(true);
  });
  it("rejects spaces at the start or end, like the server", () => {
    expect(checkPassword(" Tricycle-77").acceptable).toBe(false);
    expect(checkPassword("Tricycle-77 ").acceptable).toBe(false);
    expect(checkPassword("tricycle by the sea").acceptable).toBe(true);
  });
  it("rejects the user's email name, name parts and the app's name", () => {
    expect(checkPassword("maria.santos99", ctx).acceptable).toBe(false);
    expect(checkPassword("SANTOS-forever-1", ctx).acceptable).toBe(false);
    expect(checkPassword("Kadao-2026-ride", ctx).acceptable).toBe(false);
    expect(checkPassword("Bolinao-Demo-2026").acceptable).toBe(false);
    expect(checkPassword("Tricycle-77-sunset", ctx).acceptable).toBe(true);
  });
  it("more length and variety score higher", () => {
    expect(checkPassword("abcdefghij").label).toBe("Fair");
    expect(checkPassword("abcdefghijkl").label).toBe("Good");
    expect(checkPassword("Tricycle-77").label).toBe("Good");
    expect(checkPassword("Tricycle-77-xy").label).toBe("Strong");
    expect(checkPassword("mango sunset tricycle beach").label).toBe("Strong");
  });
  it("a password that fails a required rule is always Weak", () => {
    expect(checkPassword("maria-Very-Long-Password-123", ctx)).toMatchObject({ score: 1, label: "Weak", acceptable: false });
  });
});
