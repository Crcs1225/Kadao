// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

const signOut = vi.fn(async () => undefined);
const leaveTo = vi.fn();
vi.mock("@convex-dev/auth/react", () => ({ useAuthActions: () => ({ signOut }) }));
vi.mock("@clerk/nextjs", () => ({ useClerk: () => ({ signOut: vi.fn() }) }));
vi.mock("./clerk-convex-provider", async () => ({ ClerkSessionContext: (await import("react")).createContext(false) }));
vi.mock("@/lib/leave-to", () => ({ leaveTo: (path: string) => leaveTo(path) }));

import { SignOutConfirm } from "./sign-out-button";

function Harness({ beforeSignOut, goesOffDuty }: { beforeSignOut?: () => Promise<unknown>; goesOffDuty?: boolean }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" onClick={() => setOpen(true)}>open</button><SignOutConfirm open={open} onOpenChange={setOpen} beforeSignOut={beforeSignOut} goesOffDuty={goesOffDuty} /></>;
}

describe("SignOutConfirm", () => {
  it("asks first; Cancel keeps the session", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("open"));
    expect(await screen.findByRole("heading", { name: "Sign out?" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Sign out?" })).toBeNull());
    expect(signOut).not.toHaveBeenCalled();
  });

  it("a driver goes off duty before signing out, then leaves for the sign-in page", async () => {
    const user = userEvent.setup();
    const offDuty = vi.fn(async () => undefined);
    render(<Harness beforeSignOut={offDuty} goesOffDuty />);
    await user.click(screen.getByText("open"));
    await user.click(await screen.findByRole("button", { name: "Go off duty and sign out" }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith("/sign-in"));
    expect(offDuty).toHaveBeenCalledBefore(signOut);
  });
});
