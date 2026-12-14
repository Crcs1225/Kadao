// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { DatePicker } from "./date-picker";

/** Today, as the picker shows it: local "YYYY-MM-DD". */
const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const shift = (days: number) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + days); return key(d); };
const dayButton = (day: string) => document.querySelector(`[data-day="${new Date(`${day}T12:00:00`).toDateString()}"]`) as HTMLButtonElement;

function Controlled({ onChange, ...rest }: { onChange: (day: string) => void; min?: string; max?: string }) {
  const [day, setDay] = useState("");
  return <DatePicker aria-label="Date" value={day} onChange={(next) => { setDay(next); onChange(next); }} {...rest} />;
}

describe("DatePicker", () => {
  it("shows the placeholder, then gives back the picked day as YYYY-MM-DD and shows it", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Controlled onChange={onChange} />);
    expect(screen.getByRole("button", { name: "Date" }).textContent).toContain("Pick a date");
    await user.click(screen.getByRole("button", { name: "Date" }));
    const today = shift(0);
    await user.click(dayButton(today));
    expect(onChange).toHaveBeenCalledWith(today);
    expect(screen.getByRole("button", { name: "Date" }).textContent).toContain(String(new Date(`${today}T12:00:00`).getDate()));
  });

  it("does not let you pick a day before min or after max", async () => {
    const user = userEvent.setup();
    render(<Controlled onChange={() => undefined} min={shift(0)} max={shift(1)} />);
    await user.click(screen.getByRole("button", { name: "Date" }));
    expect(dayButton(shift(0)).disabled).toBe(false);
    expect(dayButton(shift(1)).disabled).toBe(false);
    const after = dayButton(shift(2));
    if (after) expect(after.disabled).toBe(true);
  });

  it("posts its day with a form, blocks an empty required form, and clears on form reset", async () => {
    const user = userEvent.setup();
    render(<form aria-label="f"><DatePicker aria-label="Start" name="start" required defaultValue={shift(3)} /></form>);
    const form = screen.getByRole("form", { name: "f" }) as HTMLFormElement;
    expect(new FormData(form).get("start")).toBe(shift(3));
    expect(form.checkValidity()).toBe(true);

    await user.click(screen.getByRole("button", { name: "Start" }));
    await user.click(dayButton(shift(4)));
    expect(new FormData(form).get("start")).toBe(shift(4));

    fireEvent.reset(form);
    expect(await screen.findByDisplayValue(shift(3), {}, { timeout: 1000 })).toBeTruthy();
  });

  it("a required picker with no day stops the form", () => {
    render(<form aria-label="f"><DatePicker aria-label="Birthday" required value="" onChange={() => undefined} /></form>);
    expect((screen.getByRole("form", { name: "f" }) as HTMLFormElement).checkValidity()).toBe(false);
  });

  it("a kept day that falls outside a moved min stops the form, like a native date input", () => {
    const { rerender } = render(<form aria-label="f"><DatePicker aria-label="Out" name="out" defaultValue={shift(2)} min={shift(1)} /></form>);
    const form = screen.getByRole("form", { name: "f" }) as HTMLFormElement;
    expect(form.checkValidity()).toBe(true);
    rerender(<form aria-label="f"><DatePicker aria-label="Out" name="out" defaultValue={shift(2)} min={shift(5)} /></form>);
    expect(form.checkValidity()).toBe(false);
  });

  it("offers month and year menus for a birthday", async () => {
    const user = userEvent.setup();
    render(<DatePicker aria-label="Birthday" yearPicker max={shift(0)} />);
    await user.click(screen.getByRole("button", { name: "Birthday" }));
    expect(screen.getAllByRole("combobox").length).toBe(2);
  });
});
