// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BlogBody } from "./blog-body";

describe("BlogBody", () => {
  it("renders headings, lists, bold and safe links, never raw HTML", () => {
    const { container } = render(
      <BlogBody body={"## The tower\n\nBuilt in **1905**. See [stays](/resorts) and [Wikipedia](https://en.wikipedia.org/wiki/Bolinao).\n\n- One\n- Two\n\n<script>alert(1)</script> [bad](javascript:void)"} />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "The tower" })).toBeTruthy();
    expect(screen.getByText("1905").tagName).toBe("STRONG");
    expect(screen.getByRole("link", { name: "stays" }).getAttribute("href")).toBe("/resorts");
    const ext = screen.getByRole("link", { name: "Wikipedia" });
    expect(ext.getAttribute("target")).toBe("_blank");
    expect(ext.getAttribute("rel")).toContain("noopener");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(container.querySelector("script")).toBeNull();
    expect(screen.queryByRole("link", { name: "bad" })).toBeNull();
  });
});

describe("BlogBody photos", () => {
  it("shows uploaded photos with their caption and leaves out photos without a file", () => {
    render(<BlogBody body={"Intro.\n\n![The old light](image:abc123def4)\n\n![Gone](image:missing123)"} images={[{ id: "abc123def4", url: "https://files.example/a.png" }]} />);
    const img = screen.getByRole("img", { name: "The old light" });
    expect(img.getAttribute("src")).toBe("https://files.example/a.png");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(screen.getByText("The old light", { selector: "figcaption" })).toBeTruthy();
    expect(screen.queryByRole("img", { name: "Gone" })).toBeNull();
  });
});
