import { describe, expect, it } from "vitest";

import { bodyToDoc, docToBody } from "./blog-doc";

const body = [
  "## The old light",
  "Built in **1905** on [Punta Piedra](/resorts). See [Wikipedia](https://en.wikipedia.org/wiki/Bolinao).",
  "### Getting there",
  "- Ride from town\n- Walk up the hill",
  "1. Book a ride\n2. Bring water",
  "![The lighthouse at dusk](image:kg2photo123)",
  "Last words.",
].join("\n\n");

describe("blog editor document", () => {
  it("keeps every supported format through the editor unchanged", () => {
    const doc = bodyToDoc(body, [{ id: "kg2photo123", url: "https://files.example/a.png" }]);
    expect(doc.content?.find((n) => n.type === "image")?.attrs).toEqual({ src: "https://files.example/a.png", alt: "The lighthouse at dusk", blogId: "kg2photo123" });
    expect(docToBody(doc)).toBe(body);
  });

  it("drops what posts cannot hold: unsafe links, empty blocks, photos without a stored file", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Click", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }, { type: "text", text: " here" }] },
        { type: "paragraph" },
        { type: "heading", attrs: { level: 2 }, content: [] },
        { type: "image", attrs: { src: "https://evil.example/x.png", alt: "x", blogId: null } },
        { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "One", marks: [{ type: "bold" }] }] }, { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "nested" }] }] }] }] }] },
      ],
    };
    expect(docToBody(doc)).toBe("Click here\n\n- **One** nested");
  });

  it("starts an empty post with one empty paragraph", () => {
    expect(bodyToDoc("", [])).toEqual({ type: "doc", content: [{ type: "paragraph" }] });
  });
});
