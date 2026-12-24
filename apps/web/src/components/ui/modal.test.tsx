// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Activity, StrictMode, useState } from "react";
import { describe, expect, it } from "vitest";

import { Modal } from "./modal";

function Page() {
  const [adding, setAdding] = useState(false);
  return <><button onClick={() => setAdding(true)}>Add</button>{adding ? <Modal defaultOpen title="Add a place" onClose={() => setAdding(false)}><button onClick={() => setAdding(false)}>Done</button></Modal> : null}</>;
}

describe("Modal", () => {
  it("opens from its button when React runs effects twice (local development)", async () => {
    render(<StrictMode><Page /></StrictMode>);
    await userEvent.setup().click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("dialog", { name: "Add a place" })).toBeTruthy();
  });

  // Next.js keeps a page you left as a hidden Activity.
  it("is gone on the next page and back when you return, so its button is never dead", async () => {
    const user = userEvent.setup();
    const at = (mode: "visible" | "hidden") => <Activity mode={mode}><Page /></Activity>;
    const { rerender } = render(at("visible"));
    await user.click(screen.getByRole("button", { name: "Add" }));
    rerender(at("hidden"));
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(at("visible"));
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("dialog", { name: "Add a place" })).toBeTruthy();
  });
});
