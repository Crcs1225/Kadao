// @vitest-environment jsdom
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({ siteKey: "site" as string | null, verified: [] as unknown[], refuse: false }));
vi.mock("convex/react", () => {
  const convex = {
    query: async () => ({ siteKey: server.siteKey }),
    action: async (_ref: unknown, args: unknown) => {
      server.verified.push(args);
      if (server.refuse) throw new Error("bot_check_failed");
      return null;
    },
  };
  return { useConvex: () => convex, useQuery: () => ({ siteKey: server.siteKey }) };
});

import { BotCheck, useBotCheck } from "./bot-check";

let pass: (who: string) => Promise<void>;
function Form() {
  const bot = useBotCheck("sign_in");
  // eslint-disable-next-line react-hooks/globals
  pass = bot.pass;
  return <BotCheck {...bot.widget} />;
}

type Options = { sitekey: string; action: string; callback: (token: string) => void };
let widget: Options;
const turnstile = { render: vi.fn((_el: HTMLElement, options: Options) => { widget = options; return "w1"; }), reset: vi.fn(), remove: vi.fn() };

beforeEach(() => {
  Object.assign(server, { siteKey: "site", verified: [], refuse: false });
  Object.assign(window, { turnstile });
});
afterEach(() => vi.clearAllMocks());

describe("bot check on a form", () => {
  it("does nothing while the check is off", async () => {
    server.siteKey = null;
    render(<Form />);
    await pass("driver01");
    expect(turnstile.render).not.toHaveBeenCalled();
    expect(server.verified).toEqual([]);
  });

  it("waits for Cloudflare's answer, sends it for this person, then asks for a new one", async () => {
    const { unmount } = render(<Form />);
    await waitFor(() => expect(turnstile.render).toHaveBeenCalled());
    expect(widget).toMatchObject({ sitekey: "site", action: "sign_in" });
    let done = false;
    const sending = pass("driver01").then(() => { done = true; });
    await act(async () => { await Promise.resolve(); });
    expect(done).toBe(false);
    await act(async () => { widget.callback("token-1"); await sending; });
    expect(server.verified).toEqual([{ purpose: "sign_in", who: "driver01", token: "token-1" }]);
    expect(turnstile.reset).toHaveBeenCalledWith("w1");
    unmount();
    expect(turnstile.remove).toHaveBeenCalledWith("w1");
  });

  it("stops the form when the answer is refused, and still starts again", async () => {
    server.refuse = true;
    render(<Form />);
    await waitFor(() => expect(turnstile.render).toHaveBeenCalled());
    await act(async () => {
      widget.callback("token-1");
      await expect(pass("driver01")).rejects.toThrow("bot_check_failed");
    });
    expect(turnstile.reset).toHaveBeenCalledTimes(1);
  });
});
