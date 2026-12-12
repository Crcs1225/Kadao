import { describe, expect, it } from "vitest";

import { chatQuickReplies, chatWriterRole } from "./chatReplies";

describe("chat quick replies", () => {
  it("works out who is writing from who they talk to", () => {
    expect(chatWriterRole("ride", "tourist")).toBe("driver");
    expect(chatWriterRole("stay", "tourist")).toBe("resort");
    expect(chatWriterRole("event", "tourist")).toBe("restaurant");
    expect(chatWriterRole("order", "restaurant")).toBe("tourist");
  });

  it("offers replies that fit the writer and the booking", () => {
    expect(chatQuickReplies("ride", "driver")).toContain("I’m on my way");
    expect(chatQuickReplies("event", "restaurant")).toContain("That date is available");
    expect(chatQuickReplies("order", "restaurant")).toContain("Your order is ready");
    expect(chatQuickReplies("stay", "tourist")).toContain("What time is check-in?");
  });
});
