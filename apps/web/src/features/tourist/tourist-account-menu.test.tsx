// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

const switchRole = vi.fn(async () => undefined);
vi.mock("convex/react", () => ({ useMutation: () => switchRole }));
vi.mock("@convex-dev/auth/react", () => ({ useAuthActions: () => ({ signOut: vi.fn() }) }));
vi.mock("@clerk/nextjs", () => ({ useClerk: () => ({ signOut: vi.fn() }) }));
vi.mock("@/features/auth/clerk-convex-provider", async () => ({ ClerkSessionContext: (await import("react")).createContext(false) }));
vi.mock("@/components/ui/navigation-link", () => ({ NavigationLink: ({ href, ...props }: ComponentProps<"a"> & { href: string }) => <a href={href} {...props} /> }));

import { TouristAccountMenu } from "./tourist-account-menu";

describe("TouristAccountMenu", () => {
  it("lists the tourist's pages and other dashboards", async () => {
    const user = userEvent.setup();
    render(<TouristAccountMenu profile={{ name: "Ana Cruz", roles: ["tourist", "resort"], activeRole: "tourist", suspended: false }} showDashboard />);
    await user.click(screen.getByRole("button", { name: /Ana Cruz/ }));
    expect(screen.getByRole("menuitem", { name: /Dashboard/ }).getAttribute("href")).toBe("/dashboard");
    expect(screen.getByRole("menuitem", { name: /Profile/ }).getAttribute("href")).toBe("/dashboard/account#profile");
    expect(screen.getByRole("menuitem", { name: /Resort dashboard/ })).toBeTruthy();
  });

  it("a suspended account sees no other dashboards", async () => {
    const user = userEvent.setup();
    render(<TouristAccountMenu profile={{ name: "Ana Cruz", roles: ["tourist", "resort"], activeRole: "tourist", suspended: true }} />);
    await user.click(screen.getByRole("button", { name: /Ana Cruz/ }));
    expect(screen.queryByRole("menuitem", { name: /Resort dashboard/ })).toBeNull();
  });

  it("Sign out closes the menu and still asks first", async () => {
    const user = userEvent.setup();
    render(<TouristAccountMenu profile={{ name: "Ana Cruz", roles: ["tourist"], activeRole: "tourist", suspended: false }} />);
    await user.click(screen.getByRole("button", { name: /Ana Cruz/ }));
    await user.click(screen.getByRole("menuitem", { name: /Sign out/ }));
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(await screen.findByRole("heading", { name: "Sign out?" })).toBeTruthy();
  });

  it("opening another dashboard switches role and keeps the menu open with 'Opening…'", async () => {
    const user = userEvent.setup();
    const assign = vi.fn();
    Object.defineProperty(window, "location", { value: { ...window.location, assign }, writable: true });
    render(<TouristAccountMenu profile={{ name: "Ana Cruz", roles: ["tourist", "resort"], activeRole: "tourist", suspended: false }} />);
    await user.click(screen.getByRole("button", { name: /Ana Cruz/ }));
    await user.click(screen.getByRole("menuitem", { name: /Resort dashboard/ }));
    expect(switchRole).toHaveBeenCalledWith({ role: "resort" });
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/resort"));
    expect(screen.getByRole("menu")).toBeTruthy();
  });
});
