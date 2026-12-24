// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

let pathname = "/admin";
let role = "super_admin";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ push: vi.fn() }) }));
vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    useQuery: (query: Parameters<typeof getFunctionName>[0]) => {
      const name = getFunctionName(query);
      if (name === "me:profile") return { name: "Ana Cruz", activeRole: role };
      if (name === "notifications:unreadCount") return 0;
      if (name === "adminAnalytics:waiting") return { limit: 100, counts: { qrPayments: 2, refundsToSend: 1 } };
      return undefined;
    },
  };
});
vi.mock("@/components/ui/mobile-drawer", () => ({ MobileDrawer: () => null }));
vi.mock("@/features/auth/sign-out-button", () => ({ SignOutButton: () => null }));
vi.mock("@/components/ui/navigation-link", () => ({ NavigationLink: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a> }));

import { AdminShell } from "./admin-shell";

beforeEach(() => { pathname = "/admin"; role = "super_admin"; });
const menu = () => within(screen.getByRole("navigation", { name: "Admin sections" }));

it("shows a short menu: closed groups say how much waits inside and open on a tap", async () => {
  render(<AdminShell>Page</AdminShell>);
  expect(menu().getByRole("link", { name: /Dashboard/ })).toBeTruthy();
  expect(menu().queryByRole("link", { name: /Refunds/ })).toBeNull();
  const money = menu().getByRole("button", { name: /Money/ });
  expect(money.textContent).toContain("3 waiting");
  await userEvent.click(money);
  expect(menu().getByRole("link", { name: /Refunds/ })).toBeTruthy();
  await userEvent.click(money);
  expect(menu().queryByRole("link", { name: /Refunds/ })).toBeNull();
});

it("opens the group of the page you are on, also for a page under it", () => {
  pathname = "/admin/users/abc";
  render(<AdminShell>Page</AdminShell>);
  expect(menu().getByRole("button", { name: /Setup/ }).getAttribute("aria-expanded")).toBe("true");
  expect(menu().getByRole("link", { name: /Users/ })).toBeTruthy();
});

it("hides super admin pages from other admins", () => {
  role = "admin"; pathname = "/admin/settings";
  render(<AdminShell>Page</AdminShell>);
  expect(menu().getByRole("link", { name: /Settings/ })).toBeTruthy();
  expect(menu().queryByRole("link", { name: /All records/ })).toBeNull();
});
