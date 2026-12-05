import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { seededBackend, signInAs } from "../test/helpers";

describe("owned media", () => {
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
