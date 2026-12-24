// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMemo, useState } from "react";
import { describe, expect, it } from "vitest";

import { DataTable, dataColumns } from "./data-table";

type Guide = { id: string; name: string; tours: number };
const col = dataColumns<Guide>();
const columns = col.columns([
  col.accessor("name", { header: "Guide" }),
  col.accessor("tours", { header: "Tours", meta: { align: "right" } }),
  col.display({ id: "actions", header: "Actions", cell: (c) => <button type="button">Open {c.row.original.name}</button> }),
]);
const data: Guide[] = [{ id: "1", name: "Liza", tours: 3 }, { id: "2", name: "Ana", tours: 9 }, { id: "3", name: "Ben", tours: 1 }];
const names = () => screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[0]!.textContent);

describe("DataTable", () => {
  it("renders a semantic table and sorts by a header", async () => {
    render(<DataTable label="Guides" data={data} columns={columns} getRowId={(g) => g.id} empty="No guides" />);
    expect(screen.getByRole("region", { name: "Guides" })).toBeTruthy();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Guide", "Tours", "Actions"]);
    expect(names()).toEqual(["Liza", "Ana", "Ben"]);
    // Display columns never sort.
    expect(within(screen.getByRole("columnheader", { name: "Actions" })).queryByRole("button")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Guide" }));
    expect(names()).toEqual(["Ana", "Ben", "Liza"]);
    expect(screen.getByRole("columnheader", { name: "Guide" }).getAttribute("aria-sort")).toBe("ascending");
    await userEvent.click(screen.getByRole("button", { name: "Guide" }));
    expect(names()).toEqual(["Liza", "Ben", "Ana"]);
  });

  it("leaves server-owned sorting to the caller and keeps the rows as given", async () => {
    const seen: unknown[] = [];
    render(<DataTable label="Guides" data={data} columns={columns} getRowId={(g) => g.id} empty="No guides"
      sorting={[]} onSortingChange={(next) => seen.push(next)} />);
    await userEvent.click(screen.getByRole("button", { name: "Tours" }));
    expect(seen).toEqual([[{ id: "tours", desc: true }]]);
    expect(names()).toEqual(["Liza", "Ana", "Ben"]);
  });

  it("does not offer sorting while more rows are still to load", () => {
    render(<DataTable label="Guides" data={data} columns={columns} getRowId={(g) => g.id} empty="No guides" complete={false} />);
    expect(screen.queryByRole("button", { name: "Guide" })).toBeNull();
  });

  it("shows loading, then the empty message, across all columns", () => {
    const { rerender } = render(<DataTable label="Guides" data={undefined} columns={columns} getRowId={(g) => g.id} empty="No guides" loadingText="Loading guides…" />);
    expect(screen.getByRole("cell").textContent).toBe("Loading guides…");
    expect(screen.getByRole("cell").getAttribute("colspan")).toBe("3");
    rerender(<DataTable label="Guides" data={[]} columns={columns} getRowId={(g) => g.id} empty="No guides" />);
    expect(screen.getByRole("cell").textContent).toBe("No guides");
  });

  it("keeps the focus in a cell's field while you type, also when the columns depend on what is typed", async () => {
    function Form() {
      const [text, setText] = useState("");
      const cols = useMemo(() => col.columns([col.display({ id: "ref", header: "Reference", cell: () => <input aria-label="Reference" value={text} onChange={(e) => setText(e.target.value)} /> })]), [text]);
      return <DataTable label="Pay" data={data.slice(0, 1)} columns={cols} getRowId={(g) => g.id} empty="None" />;
    }
    render(<Form />);
    await userEvent.type(screen.getByLabelText("Reference"), "REF123");
    expect((screen.getByLabelText("Reference") as HTMLInputElement).value).toBe("REF123");
    expect(document.activeElement).toBe(screen.getByLabelText("Reference"));
  });
});
