import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { seededBackend, signInAs } from "../test/helpers";

describe("owned media", () => {
  it("rejects repeat uploads before creating another storage object", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const upload = { purpose: "profile_photo" as const, mime: "image/jpeg", bytes: Uint8Array.of(255, 216, 255).buffer };
    for (let attempt = 0; attempt < 12; attempt++) await tourist.action(api.media.upload, upload);
    const before = await t.run(async (ctx) => (await ctx.db.system.query("_storage").take(100)).length);
    await expect(tourist.action(api.media.upload, upload)).rejects.toThrow(/upload_rate_limited/);
    expect(await t.run(async (ctx) => (await ctx.db.system.query("_storage").take(100)).length)).toBe(before);
  });

  it("only the uploader can attach a photo and a successful attachment can be retried", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const other = await signInAs(t, "driver01");
    const photoId = await tourist.action(api.media.upload, { purpose: "profile_photo", mime: "image/jpeg", bytes: Uint8Array.of(255, 216, 255).buffer });
    await expect(other.mutation(api.me.setPhoto, { photoId })).rejects.toThrow(/upload_not_owned/);
    await expect(tourist.mutation(api.me.setPhoto, { photoId })).resolves.toBeNull();
    await expect(tourist.mutation(api.me.setPhoto, { photoId })).resolves.toBeNull();
    await expect(other.mutation(api.me.setPhoto, { photoId })).rejects.toThrow(/upload_not_owned/);
  });
});
