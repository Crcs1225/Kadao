import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BlogShare } from "./blog-share";

describe("BlogShare", () => {
  it("links to Facebook and X with the post's address and title", () => {
    const html = renderToStaticMarkup(<BlogShare url="https://kadao.app/blog/food-guide" title="Food & fun" />);
    expect(html).toContain("sharer.php?u=https%3A%2F%2Fkadao.app%2Fblog%2Ffood-guide");
    expect(html).toContain("text=Food%20%26%20fun&amp;url=https%3A%2F%2Fkadao.app%2Fblog%2Ffood-guide");
    expect(html).toContain("Copy link");
    for (const name of ["WhatsApp", "Telegram", "Threads", "LinkedIn", "Reddit", "Email"]) expect(html).toContain(`Share on ${name}`.replace("on Email", "by Email"));
  });
});
