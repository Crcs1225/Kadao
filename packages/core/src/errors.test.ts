/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { describeError, UNKNOWN_ERROR } from "./errors";

const BACKEND = join(__dirname, "../../backend/convex");
const sources = [BACKEND, join(BACKEND, "lib")].flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => readFileSync(join(dir, f), "utf8")));

describe("what an error means to the person", () => {
  it("has a sentence for every code the backend can throw", () => {
    const codes = [...new Set(sources.flatMap((s) => [...s.matchAll(/code: "([a-z_]+)"/g)].map((m) => m[1]!)))];
    expect(codes.length).toBeGreaterThan(250);
    expect(codes.filter((code) => describeError(code) === UNKNOWN_ERROR)).toEqual([]);
  });

  it("never shows a code or an internal error", () => {
    for (const data of ["no_such_code", { code: "no_such_code" }, { code: 7 }, {}, null, undefined, "toString", { code: "constructor" }]) expect(describeError(data)).toBe(UNKNOWN_ERROR);
  });

  it("uses the details the backend sends, and a plain sentence without them", () => {
    expect(describeError({ code: "cash_amount_changed", amount: 36_000 })).toContain("₱360.00");
    expect(describeError({ code: "invalid_details", fields: ["phone"] })).toMatch(/mobile number/);
    expect(describeError({ code: "invalid_details", fields: ["nope"] })).toBe(describeError("invalid_details"));
    expect(describeError({ code: "credit_insufficient", balance: 5_000 })).toContain("₱50.00");
    expect(describeError("credit_insufficient")).not.toContain("₱");
  });
});
