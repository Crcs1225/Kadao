import { RETENTION_DAYS } from "@kadao/core";
import { describe, expect, it, vi } from "vitest";

import { api } from "./_generated/api";
import type { TableNames } from "./_generated/dataModel";
import { PERSONAL_RECORDS } from "./lib/personalRecords";
import { TABLE_RULES } from "./lib/tableRules";
import schema from "./schema";
import { seededBackend, signInAs } from "../test/helpers";

type Json = { type: string; value?: unknown; tableName?: string };

/** Every field of a table that holds a profile id, with its path. */
function profileFields(json: Json, path = ""): string[] {
  if (json.type === "id") return json.tableName === "profiles" ? [path] : [];
  if (json.type === "array") return profileFields(json.value as Json, path);
  if (json.type === "union") return (json.value as Json[]).flatMap((v) => profileFields(v, path));
  if (json.type === "object") {
    return Object.entries(json.value as Record<string, { fieldType: Json }>).flatMap(([key, f]) => profileFields(f.fieldType, path ? `${path}.${key}` : key));
  }
  return [];
}

describe("table rules", () => {
  const tables = Object.keys(schema.tables) as TableNames[];

  it("cover every table", () => {
    expect(Object.keys(TABLE_RULES).sort()).toEqual([...tables].sort());
  });

  it.each(tables)("%s: every field that points at a person is named", (table) => {
    const validator = schema.tables[table].validator as unknown as { json: Json };
    const { subject = [], actor = [], personal } = TABLE_RULES[table];
    expect([...subject, ...actor].sort()).toEqual([...new Set(profileFields(validator.json))].sort());
    if (subject.length) expect(personal, `${table} belongs to a person`).toBeTruthy();
  });

  it("every table that belongs to a person says what the download and the account deletion do", () => {
    const personal = tables.filter((table) => TABLE_RULES[table].subject?.length && table !== "profiles");
    expect(Object.keys(PERSONAL_RECORDS).sort()).toEqual(personal.sort());
  });

  it("use every retention period", () => {
    // Papers of partners share one period over three tables.
    const used = new Set(tables.flatMap((table) => TABLE_RULES[table].keep ?? []));
    expect([...used].sort()).toEqual(Object.keys(RETENTION_DAYS).sort());
  });
});

describe("demo reset", () => {
  it("clears what demo use left behind, and keeps the blog, the email limits and the sign-ins", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      vi.stubEnv("DEMO_MODE", "true");
      const t = await seededBackend();
      const admin = await signInAs(t, "superadmin");
      const users = await t.run(async (ctx) => {
        const tenant = (await ctx.db.query("tenants").first())!;
        const author = (await ctx.db.query("profiles").first())!;
        const postId = await ctx.db.insert("blogPosts", {
          tenantId: tenant._id, slug: "patar-at-sunset", title: "Patar at sunset", excerpt: "", tags: [], featured: false, status: "published",
          sources: [], readMinutes: 2, publishedAt: 1, updatedAt: 1, authorId: author._id,
        });
        await ctx.db.insert("blogBodies", { postId, body: "Go early." });
        await ctx.db.insert("emailBudget", { dailyLimit: 90, monthlyLimit: 2000, inquiryDaily: 10, perBusinessDaily: 2 });
        await ctx.db.insert("shareCodes", { profileId: author._id, code: "abcdefgh" });
        for (let i = 0; i < 510; i++) await ctx.db.insert("dailyCounters", { tenantId: tenant._id, key: "test", day: "2026-12-01", count: i });
        return (await ctx.db.query("users").collect()).length;
      });

      await admin.mutation(api.admin.resetDemo, {});
      await t.finishAllScheduledFunctions(vi.runAllTimers);

      await t.run(async (ctx) => {
        const [tenant, ...others] = await ctx.db.query("tenants").collect();
        expect(others).toEqual([]);
        expect(await ctx.db.query("blogPosts").collect()).toMatchObject([{ slug: "patar-at-sunset", tenantId: tenant!._id, authorId: null }]);
        expect(await ctx.db.query("blogBodies").collect()).toHaveLength(1);
        expect(await ctx.db.query("emailBudget").collect()).toHaveLength(1);
        expect(await ctx.db.query("users").collect()).toHaveLength(users);
        expect(await ctx.db.query("shareCodes").collect()).toEqual([]);
        expect(await ctx.db.query("dailyCounters").withIndex("by_creation_time").filter((q) => q.eq(q.field("key"), "test")).collect()).toEqual([]);
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
