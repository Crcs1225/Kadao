import { expect, it } from "vitest";

import { seededBackend } from "../test/helpers";
import { internal } from "./_generated/api";

it("renames a pickup point and a destination description from the CLI, and refuses bad input", async () => {
  const t = await seededBackend();
  const [terminal, destination] = await t.run(async (ctx) => [await ctx.db.query("terminals").first(), await ctx.db.query("destinations").first()]);
  expect(await t.mutation(internal.placeNames.rename, { table: "terminals", id: terminal!._id, name: "  Poblacion Town Center " }))
    .toEqual({ from: terminal!.name, to: "Poblacion Town Center" });
  await t.mutation(internal.placeNames.rename, { table: "destinations", id: destination!._id, description: "The town center." });
  const [t2, d2] = await t.run(async (ctx) => [await ctx.db.get(terminal!._id), await ctx.db.get(destination!._id)]);
  expect(t2!.name).toBe("Poblacion Town Center");
  expect(d2!.description).toBe("The town center.");
  await expect(t.mutation(internal.placeNames.rename, { table: "terminals", id: terminal!._id, name: " " })).rejects.toThrow(/non-empty/);
  await expect(t.mutation(internal.placeNames.rename, { table: "terminals", id: terminal!._id, description: "x" })).rejects.toThrow(/Only destinations/);
  await expect(t.mutation(internal.placeNames.rename, { table: "destinations", id: terminal!._id, name: "x" })).rejects.toThrow(/No destinations/);
});
