// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LeadsPanel } from "./leads-panel";

const calls: [string, unknown][] = [];
let activeRole: string;
let account: Record<string, unknown>;

vi.mock("convex/react", () => ({
  useQuery: (fn: never) => (getFunctionName(fn) === "me:profile" ? { activeRole } : undefined),
  useMutation: (fn: never) => async (args: unknown) => { calls.push([getFunctionName(fn), args]); return null; },
  useAction: () => vi.fn(),
  usePaginatedQuery: () => ({
    results: [{ _id: "l1", kind: "driver", name: "Jun Reyes", phone: "09171234567", message: "", status: "new", submittedAt: 0, handledByName: null, accounts: [account] }],
    status: "Exhausted", loadMore: vi.fn(),
  }),
}));

beforeEach(() => {
  calls.length = 0;
  activeRole = "super_admin";
  account = { id: "p1", name: "Jun R", username: "jun@example.com", roles: ["tourist"], suspended: false, samePhone: true, sameEmail: false, canGiveRole: true };
});
afterEach(cleanup);

it("gives the role to the account the person already has, then closes the request", async () => {
  render(<LeadsPanel />);
  fireEvent.click(screen.getByRole("button", { name: "Give driver role" }));
  expect(screen.getByText(/make sure this account is really theirs/)).toBeTruthy();
  expect(calls).toEqual([]);
  fireEvent.click(screen.getAllByRole("button", { name: "Give driver role" }).at(-1)!);
  await waitFor(() => expect(calls).toEqual([
    ["adminUsers:setRoles", { profileId: "p1", roles: ["tourist", "driver"], expected: ["tourist"] }],
    ["partnerLeads:update", { leadId: "l1", status: "account_created" }],
  ]));
});

it("offers no button to an admin, or when the account already has the role", () => {
  activeRole = "admin";
  account.canGiveRole = false;
  render(<LeadsPanel />);
  expect(screen.queryByRole("button", { name: "Give driver role" })).toBeNull();
  expect(screen.getByText("A super admin can give this account the role.")).toBeTruthy();
  cleanup();
  account = { ...account, roles: ["tourist", "driver"] };
  render(<LeadsPanel />);
  expect(screen.getByText(/Has the driver role/)).toBeTruthy();
});
