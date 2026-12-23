// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useQuery = vi.fn();
vi.mock("convex/react", () => ({ useQuery: (...args: unknown[]) => useQuery(...args) }));

import { NeedsYouNow, WAITING_ITEMS, waitingByPage, waitingText } from "./admin-waiting";

const none = Object.fromEntries(WAITING_ITEMS.map((item) => [item.key, 0])) as Parameters<typeof waitingByPage>[0];

describe("Needs you now", () => {
  beforeEach(() => useQuery.mockReset());

  it("lists only what waits, the urgent first, each linking to its page", () => {
    useQuery.mockReturnValue({ limit: 100, counts: { ...none, photos: 3, sos: 1, stayRefunds: 2 } });
    render(<NeedsYouNow />);
    const links = within(screen.getByRole("list")).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/admin/incidents", "/admin/refunds?tab=stays", "/admin/visitor-photos"]);
    expect(links[0]!.textContent).toContain("SOS alerts");
  });

  it("says all clear when nothing waits", () => {
    useQuery.mockReturnValue({ limit: 100, counts: none });
    render(<NeedsYouNow />);
    expect(screen.getByText("All clear.")).toBeTruthy();
  });

  it("adds the counts per page for the side menu", () => {
    const pages = waitingByPage({ ...none, refundsToSend: 2, stayRefunds: 1, sos: 1 });
    expect(pages.get("/admin/refunds")).toEqual({ count: 3, urgent: false });
    expect(pages.get("/admin/incidents")).toEqual({ count: 1, urgent: true });
    expect(waitingText(100, 100)).toBe("99+");
  });
});
