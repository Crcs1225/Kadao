// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("convex/react", () => ({
  useQuery: () => [{ label: "National emergency", number: "911", verified: true }, { label: "Bolinao Police", number: "0917 123 4567", verified: true }],
  useMutation: () => vi.fn(),
}));
vi.mock("@/features/site/site-parts", () => ({ TENANT: "bolinao" }));

import { EmergencyNumbers } from "./emergency-numbers-form";

it("shows the saved number, so saving another change does not erase it", () => {
  render(<EmergencyNumbers />);
  expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Bolinao Police");
  expect(screen.getByLabelText<HTMLInputElement>("Number").value).toBe("0917 123 4567");
});
