// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const calls: unknown[] = [];
let answer: unknown = { ok: true, already: false };
vi.mock("convex/react", () => ({ useMutation: () => async (args: unknown) => { calls.push(args); return answer; } }));
const checked: string[] = [];
vi.mock("@/components/bot-check", () => ({ BotCheck: () => null, useBotCheck: () => ({ pass: async (who: string) => { checked.push(who); }, widget: {} }) }));

import { NotifyForm } from "./notify-form";
import { NotifyLink } from "./notify-link";

describe("Notify me (coming-soon services)", () => {
  it("sends the email with consent and says to check the inbox", async () => {
    const user = userEvent.setup();
    render(<NotifyForm service="rentals" />);
    await user.type(screen.getByLabelText("Your email"), "ana@gmail.com");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Notify me" }));
    expect(await screen.findByText("Check your email.")).toBeTruthy();
    expect(checked).toEqual(["ana@gmail.com"]);
    expect(calls.at(-1)).toMatchObject({ service: "rentals", email: "ana@gmail.com", consent: true });
  });

  it("the confirm link acts only when the button is pressed", async () => {
    const user = userEvent.setup();
    calls.length = 0;
    answer = "entertainment";
    render(<NotifyLink action="confirm" token="abc" />);
    expect(calls).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Confirm my email" }));
    expect(await screen.findByText("You're on the list.")).toBeTruthy();
    expect(calls).toEqual([{ token: "abc" }]);
  });
});
