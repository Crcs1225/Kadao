// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

function Room({ required = false }: { required?: boolean }) {
  return (
    <form aria-label="f">
      <Select name="room" required={required}>
        <SelectTrigger aria-label="Room"><SelectValue placeholder="Choose a room" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="a">Room A</SelectItem>
          <SelectItem value="b">Room B</SelectItem>
        </SelectContent>
      </Select>
    </form>
  );
}

describe("Select", () => {
  it("shows the placeholder, then posts the chosen value with its form like a native select", async () => {
    const user = userEvent.setup();
    render(<Room />);
    const trigger = screen.getByRole("combobox", { name: "Room" });
    expect(trigger.textContent).toContain("Choose a room");
    await user.click(trigger);
    await user.click(await screen.findByRole("option", { name: "Room B" }));
    expect(trigger.textContent).toContain("Room B");
    expect(new FormData(screen.getByRole("form", { name: "f" }) as HTMLFormElement).get("room")).toBe("b");
  });

  it("a required select with nothing chosen stops the form", async () => {
    const user = userEvent.setup();
    render(<Room required />);
    const form = screen.getByRole("form", { name: "f" }) as HTMLFormElement;
    expect(form.checkValidity()).toBe(false);
    await user.click(screen.getByRole("combobox", { name: "Room" }));
    await user.click(await screen.findByRole("option", { name: "Room A" }));
    expect(form.checkValidity()).toBe(true);
  });
});
