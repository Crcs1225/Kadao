import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";

import { errorText, messageForCode } from "./errors";

const GENERIC = "Something went wrong. Try again.";
const BACKEND = join(__dirname, "../../../../packages/backend/convex");

describe("web error messages", () => {
  it("never shows a raw error code", () => {
    expect(errorText(new ConvexError({ code: "no_such_code" }))).toBe(GENERIC);
    expect(errorText(new ConvexError({ code: "forbidden" }))).not.toMatch(/^[a-z_]+$/);
  });

  it("has a message for every error code the backend can throw", () => {
    const files = [
      ...readdirSync(BACKEND).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => join(BACKEND, f)),
      ...readdirSync(join(BACKEND, "lib")).filter((f) => f.endsWith(".ts")).map((f) => join(BACKEND, "lib", f)),
    ];
    const codes = new Set(files.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/code: "([a-z_]+)"/g)].map((m) => m[1]!)));
    expect([...codes].filter((code) => messageForCode(code) === GENERIC)).toEqual([]);
  });
});
