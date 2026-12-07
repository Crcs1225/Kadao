import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend } from "../test/helpers";
import { privateMediaUrl } from "./lib/privateMedia";

afterEach(() => vi.unstubAllEnvs());

describe("private media links", () => {
  it("signs a link that opens the file, and refuses tampered or expired links", async () => {
    vi.stubEnv("MEDIA_URL_SECRET", "x".repeat(40));
    const t = await seededBackend();
    const id = await t.run((ctx) => ctx.storage.store(new Blob(["claim photo"], { type: "image/jpeg" })));
    const url = new URL((await t.run((ctx) => privateMediaUrl(ctx, id)))!);
    expect(url.pathname).toBe("/private-media");
    const path = `${url.pathname}${url.search}`;
    const ok = await t.fetch(path, { method: "GET" });
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("claim photo");

    const tampered = new URL(url); tampered.searchParams.set("sig", "0".repeat(64));
    expect((await t.fetch(`${tampered.pathname}${tampered.search}`, { method: "GET" })).status).toBe(403);
    vi.useFakeTimers({ now: Number(url.searchParams.get("exp")) + 1, toFake: ["Date"] });
    expect((await t.fetch(path, { method: "GET" })).status).toBe(403);
    vi.useRealTimers();
  });

  it("falls back to the storage link without a secret", async () => {
    vi.stubEnv("MEDIA_URL_SECRET", "");
    const t = await seededBackend();
    const id = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "image/png" })));
    expect(await t.run((ctx) => privateMediaUrl(ctx, id))).not.toContain("/private-media");
  });
});
