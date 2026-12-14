import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";

// The checklist marks paper items (`paper: true`); the query's return validator must allow it, or every
// partner home page fails to load (found on staging, 2026-12-14).
it("returns each partner's Get verified checklist, with paper items marked", async () => {
  const t = await seededBackend();
  for (const username of ["resort", "restaurant", "guide01"]) {
    const partner = await signInAs(t, username);
    const list = await partner.query(api.verification.mine, {});
    expect(list?.items.length, username).toBeGreaterThan(0);
    expect(list!.items.some((i) => i.paper), username).toBe(true);
  }
});
