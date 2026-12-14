// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

const uploads: unknown[] = [];
vi.mock("convex/react", () => ({ useAction: () => async (args: unknown) => { uploads.push(args); return `photo${uploads.length}abc`; } }));
globalThis.URL.createObjectURL = () => "blob:local-photo";

import { BlogTextEditor } from "./blog-text-editor";

/** The text as the editor last changed it. */
const seen = { body: "" };
function Harness({ start = "" }: { start?: string }) {
  const [body, setBody] = useState(start);
  return <BlogTextEditor body={body} onChange={(next) => { seen.body = next; setBody(next); }} savedImages={[{ id: "saved1photo", url: "https://files.example/saved.png" }]} />;
}

describe("BlogTextEditor", () => {
  it.each([
    ["Heading", "## Heading"],
    ["Bold", "**bold text**"],
    ["Bulleted list", "- List item"],
    ["Numbered list", "1. List item"],
    ["Link", "[link text](/resorts)"],
  ])("%s adds its format so writers need not know the symbols", async (tool, expected) => {
    const user = userEvent.setup();
    render(<Harness start="Some text." />);
    await user.click(screen.getByRole("button", { name: tool }));
    expect(seen.body.startsWith("Some text.")).toBe(true);
    expect(seen.body).toContain(expected);
  });

  it("formats the selected words", async () => {
    const user = userEvent.setup();
    render(<Harness start="Visit the lighthouse." />);
    const area = screen.getByLabelText("Text") as HTMLTextAreaElement;
    area.focus();
    area.setSelectionRange(10, 20);
    fireEvent.select(area);
    await user.click(screen.getByRole("button", { name: "Bold" }));
    expect(seen.body).toBe("Visit the **lighthouse**.");
  });

  it("uploads photos as post photos, places them as their own line and previews them", async () => {
    const user = userEvent.setup();
    render(<Harness start="First paragraph." />);
    const file = new File([new Uint8Array([137, 80, 78, 71])], "lighthouse.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Photos for the text"), { target: { files: [file] } });
    await waitFor(() => expect(seen.body).toContain("![Describe the photo](image:photo1abc)"));
    expect(uploads[0]).toMatchObject({ purpose: "blog_image", mime: "image/png" });
    expect(seen.body).toMatch(/First paragraph\.\n\n!\[Describe the photo\]\(image:photo1abc\)\n\n/);
    await user.click(screen.getByRole("button", { name: "Preview" }));
    expect(screen.getByRole("img", { name: "Describe the photo" }).getAttribute("src")).toBe("blob:local-photo");
    expect(screen.getByText("1 / 12 photos.", { exact: false })).toBeTruthy();
  });
});
