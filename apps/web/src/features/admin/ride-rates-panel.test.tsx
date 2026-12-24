// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("convex/react", () => ({ useQuery: () => undefined, useMutation: () => vi.fn() }));

import { NumberField } from "./ride-rates-panel";

function Price() {
  const [centavos, setCentavos] = useState(1500);
  return <>
    <NumberField aria-label="Each km" step="0.01" value={centavos / 100} onValue={(pesos) => setCentavos(Math.round(pesos * 100))} />
    <button type="button" onClick={() => setCentavos(1500)}>Undo</button>
    <output>{String(centavos)}</output>
  </>;
}

describe("ride price field", () => {
  it("can be emptied and typed again, with centavos, and never turns an empty field into ₱0", async () => {
    render(<Price />);
    const field = screen.getByLabelText<HTMLInputElement>("Each km");
    await userEvent.clear(field);
    expect(field.value).toBe("");
    expect(screen.getByRole("status").textContent).toBe("NaN");
    await userEvent.type(field, "12.50");
    expect(field.value).toBe("12.50");
    expect(screen.getByRole("status").textContent).toBe("1250");
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(field.value).toBe("15");
  });
});
