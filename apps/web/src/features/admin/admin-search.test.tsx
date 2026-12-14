// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Bell, LayoutDashboard, Users } from "lucide-react";
import { describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { AdminSearch } from "./admin-search";

const sections = [
  { title: "Overview", links: [{ label: "Dashboard", href: "/admin", icon: LayoutDashboard }, { label: "Updates", href: "/admin/updates", icon: Bell }] },
  { title: "Administration", links: [{ label: "Users", href: "/admin/users", icon: Users }] },
];

describe("AdminSearch", () => {
  it("opens with Ctrl+K, finds a page by name and goes there on Enter", async () => {
    const user = userEvent.setup();
    render(<AdminSearch sections={sections} />);
    expect(screen.queryByPlaceholderText("Search admin pages…")).toBeNull();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    const input = await screen.findByPlaceholderText("Search admin pages…");
    await user.type(input, "users");
    expect(screen.queryByRole("option", { name: /Updates/ })).toBeNull();
    await user.keyboard("{Enter}");
    expect(push).toHaveBeenCalledWith("/admin/users");
  });

  it("says so when no page matches", async () => {
    const user = userEvent.setup();
    render(<AdminSearch sections={sections} />);
    await user.click(screen.getByRole("button", { name: /Go to page/ }));
    await user.type(await screen.findByPlaceholderText("Search admin pages…"), "zzzz");
    expect(screen.getByText("No page with that name.")).toBeTruthy();
  });
});
