import { describe, expect, it } from "vitest";

import { noticeTopic } from "./noticeTopic";

const of = (title: string) => noticeTopic({ type: "booking", title });

describe("noticeTopic", () => {
  it("follows what the notice is about", () => {
    expect(of("Driver assigned!")).toBe("ride");
    expect(of("Guest pick-up cancelled")).toBe("ride");
    expect(of("Patar Cottages confirmed your stay")).toBe("stay");
    expect(of("New pre-order")).toBe("food");
    expect(of("Event accepted")).toBe("food");
    expect(of("New tour request")).toBe("tour");
    expect(of("Business permit accepted")).toBe("papers");
    expect(of("Your guide certificate expired")).toBe("papers");
  });
  it("money comes before the booking it belongs to", () => {
    expect(of("Part of your deposit refunded")).toBe("money");
    expect(of("Stay refunded and cancelled")).toBe("money");
  });
  it("uses the type, chat and ride when the title says nothing", () => {
    expect(noticeTopic({ type: "promotion", title: "Free ride" })).toBe("promotion");
    expect(noticeTopic({ type: "system", title: "Message from Ana", chat: {} })).toBe("chat");
    expect(noticeTopic({ type: "booking", title: "Update", bookingId: "b1" })).toBe("ride");
    expect(of("Update")).toBe("booking");
    expect(noticeTopic({ type: "system", title: "Welcome to Kadao" })).toBe("other");
  });
});
