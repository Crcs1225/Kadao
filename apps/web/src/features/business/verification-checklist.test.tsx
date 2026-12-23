// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useQuery = vi.fn();
vi.mock("convex/react", () => ({ useQuery: (...args: unknown[]) => useQuery(...args) }));

import { VerificationChecklist } from "./verification-checklist";

const permit = { id: "permit", label: "Business permit", done: true };
const payout = { id: "payout", label: "Payout account", done: false };
const pin = { id: "location", label: "Map pin", done: false };

describe("the one setup card", () => {
  beforeEach(() => useQuery.mockReset());

  it("joins the papers and the page's own steps: open steps link to their page, done ones are only named", () => {
    useQuery.mockReturnValue({ verified: true, items: [permit, payout] });
    render(<VerificationChecklist links={{ payout: "/resort/payouts", location: "/resort/listing" }} extra={[pin]} />);
    expect(screen.getByRole("heading").textContent).toBe("Finish your setup");
    expect(screen.getByText("1 of 3 done")).toBeTruthy();
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/resort/payouts", "/resort/listing"]);
    expect(screen.getByText("Done: Business permit")).toBeTruthy();
  });

  it("asks for the papers first when the partner is not verified", () => {
    useQuery.mockReturnValue({ verified: false, items: [{ ...permit, done: false }] });
    render(<VerificationChecklist links={{}} />);
    expect(screen.getByRole("heading").textContent).toBe("Get verified");
  });

  it("disappears once nothing is left", () => {
    useQuery.mockReturnValue({ verified: true, items: [permit] });
    const { container } = render(<VerificationChecklist links={{}} />);
    expect(container.innerHTML).toBe("");
  });
});
