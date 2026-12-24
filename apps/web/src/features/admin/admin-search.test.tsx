// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Bell, LayoutDashboard, Users } from "lucide-react";
import { describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { AdminSearch, matchPage } from "./admin-search";

const sections = [
  { title: "Overview", links: [{ label: "Dashboard", href: "/admin", icon: LayoutDashboard }, { label: "Updates", href: "/admin/updates", icon: Bell }] },
  { title: "Administration", links: [{ label: "Users", href: "/admin/users", icon: Users, words: "invite password suspend" }] },
];

describe("AdminSearch", () => {
  it("opens with Ctrl+K, finds a page by name and goes there on Enter", async () => {
    const user = userEvent.setup();
    render(<AdminSearch sections={sections} />);
    expect(screen.queryByPlaceholderText("What do you want to do?")).toBeNull();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    const input = await screen.findByPlaceholderText("What do you want to do?");
    await user.type(input, "users");
    expect(screen.queryByRole("option", { name: /Updates/ })).toBeNull();
    await user.keyboard("{Enter}");
    expect(push).toHaveBeenCalledWith("/admin/users");
  });

  it("finds a page by what you want to do, not only by its name", async () => {
    const user = userEvent.setup();
    render(<AdminSearch sections={sections} />);
    await user.click(screen.getByRole("button", { name: /Find a page/ }));
    await user.type(await screen.findByPlaceholderText("What do you want to do?"), "password");
    expect(screen.getByRole("option", { name: /Users/ })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Updates/ })).toBeNull();
  });

  it("matches whole words, not scattered letters, and puts a page's own name first", () => {
    expect(matchPage("Payments", "price", ["Money", "gcash", "receipt"])).toBe(0);
    expect(matchPage("Ride prices", "price", ["Setup"])).toBe(1);
    expect(matchPage("Kadao fees", "price", ["Setup", "price"])).toBe(0.5);
  });

  it("says so when no page matches", async () => {
    const user = userEvent.setup();
    render(<AdminSearch sections={sections} />);
    await user.click(screen.getByRole("button", { name: /Find a page/ }));
    await user.type(await screen.findByPlaceholderText("What do you want to do?"), "zzzz");
    expect(screen.getByText("Nothing found. Try another word.")).toBeTruthy();
  });
});
