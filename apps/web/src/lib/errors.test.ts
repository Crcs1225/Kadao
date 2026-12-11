import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";

import { errorText, UserFacingError } from "./errors";

/** The sentences themselves are tested in packages/core errors.test.ts. */
describe("web error messages", () => {
  it("unwraps backend errors, shows the app's own messages, and hides everything else", () => {
    expect(errorText(new ConvexError({ code: "already_partner" }))).toMatch(/already work with Kadao/);
    expect(errorText(new UserFacingError("Choose a smaller photo."))).toBe("Choose a smaller photo.");
    expect(errorText(new TypeError("x is undefined"))).toMatch(/Something went wrong/);
  });
});
