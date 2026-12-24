// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

const uploads: unknown[] = [];
vi.mock("convex/react", () => ({ useAction: () => async (args: unknown) => { uploads.push(args); return `photo${uploads.length}abc`; } }));
// jsdom cannot draw a picture, so the shrinking step is replaced.
vi.mock("@/lib/photo", () => ({ preparePhoto: async () => ({ bytes: new ArrayBuffer(4), mime: "image/jpeg" }), preparePhotos: async (files: File[]) => files.map(() => ({ bytes: new ArrayBuffer(4), mime: "image/jpeg" })) }));
globalThis.URL.createObjectURL = () => "blob:local-photo";


import { BlogRichEditor } from "./blog-rich-editor";

/** The text as the editor last saved it. */
const seen = { body: "" };
function Harness({ start }: { start: string }) {
  const [body, setBody] = useState(start);
  return <BlogRichEditor body={body} onChange={(next) => { seen.body = next; setBody(next); }} savedImages={[{ id: "saved1photo", url: "https://files.example/saved.png" }]} />;
}

describe("BlogRichEditor", () => {
  it("shows the post as it will look, with its saved photos", async () => {
    render(<Harness start={"## The old light\n\nBuilt in **1905**.\n\n![Dusk](image:saved1photo)"} />);
    expect(await screen.findByRole("heading", { level: 2, name: "The old light" })).toBeTruthy();
    expect(screen.getByText("1905").tagName).toBe("STRONG");
    expect(screen.getByRole("img", { name: "Dusk" }).getAttribute("src")).toBe("https://files.example/saved.png");
    for (const tool of ["Heading", "Small heading", "Bold", "Bulleted list", "Numbered list", "Link", "Undo", "Redo"]) {
      expect(screen.getByRole("button", { name: tool })).toBeTruthy();
    }
  });

  it("uploads a photo as a post photo and saves it as a photo line", async () => {
    render(<Harness start="First paragraph." />);
    await screen.findByText("First paragraph.");
    const file = new File([new Uint8Array([137, 80, 78, 71])], "lighthouse.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Photos for the text"), { target: { files: [file] } });
    await waitFor(() => expect(seen.body).toContain("](image:photo1abc)"));
    expect(uploads[0]).toMatchObject({ purpose: "blog_image", mime: "image/jpeg" });
    expect(seen.body.startsWith("First paragraph.")).toBe(true);
    // The new photo is selected, so its caption box opens right away.
    fireEvent.change(screen.getByPlaceholderText("What the photo shows"), { target: { value: "Dusk" } });
    await waitFor(() => expect(seen.body).toContain("![Dusk](image:photo1abc)"));
  });
});
