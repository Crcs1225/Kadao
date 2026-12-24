// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ConfirmProvider } from "@/components/ui/confirm-dialog";

import { UserDetail } from "./users-panel";

const save = vi.fn(async () => null);
let user: Record<string, unknown>;

vi.mock("next/navigation", () => ({ useParams: () => ({ profileId: "p1" }) }));
vi.mock("convex/react", () => ({
  useQuery: () => user, useMutation: () => save, useAction: () => vi.fn(), usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: vi.fn() }),
}));

beforeEach(() => {
  save.mockClear();
  user = {
    id: "p1", name: "Ana", username: "ana@example.com", roles: ["tourist"], activeRole: "tourist", suspended: false, linked: true,
    manageable: true, rolesChangeable: true, detailsManageable: false, passwordResettable: false, driver: null, guide: null, resorts: [], moreResorts: false,
  };
});
afterEach(cleanup);

const open = () => {
  render(<ConfirmProvider><UserDetail /></ConfirmProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Change roles" }));
};
const tick = (name: string) => fireEvent.click(screen.getByRole("checkbox", { name }));
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Save roles" }));

it("adds a role, keeps the tourist role and does not offer the retired dispatcher role", async () => {
  open();
  expect((screen.getByRole("button", { name: "Save roles" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("checkbox", { name: "Tourist" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByRole("checkbox", { name: "Dispatcher" })).toBeNull();
  tick("Driver");
  submit();
  await waitFor(() => expect(save).toHaveBeenCalledWith({ profileId: "p1", roles: ["tourist", "driver"], expected: ["tourist"] }));
});

it("asks again before giving admin access", async () => {
  open();
  tick("Admin");
  submit();
  const yes = await screen.findByRole("button", { name: "Yes, give access" });
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(yes);
  await waitFor(() => expect(save).toHaveBeenCalledWith({ profileId: "p1", roles: ["tourist", "admin"], expected: ["tourist"] }));
});

it("shows no role button when the account cannot be changed", () => {
  user.rolesChangeable = false;
  render(<ConfirmProvider><UserDetail /></ConfirmProvider>);
  expect(screen.queryByRole("button", { name: "Change roles" })).toBeNull();
});
