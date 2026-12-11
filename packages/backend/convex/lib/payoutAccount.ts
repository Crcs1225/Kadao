import { ConvexError } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { audit } from "./audit";
import { notifyActiveRoles } from "./notify";
import { addNotification } from "./notifications";

/** A payout waits this long after the owner changes the payout account. */
export const ACCOUNT_CHANGE_HOLD_MS = 48 * 60 * 60 * 1000;
export const ACCOUNT_LABEL = { gcash: "GCash", maya: "Maya", bank: "bank account" } as const;

/** Who Kadao pays out to: restaurants, resorts and, since 2026-12-11, guides (their share of late-cancelled tours). */
export type BusinessRef = { kind: "restaurant"; id: Id<"restaurants"> } | { kind: "resort"; id: Id<"resorts"> } | { kind: "guide"; id: Id<"guides"> };
export type BusinessDoc = Doc<"restaurants"> | Doc<"resorts"> | Doc<"guides">;
type Kinded = { kind: "restaurant"; doc: Doc<"restaurants"> } | { kind: "resort"; doc: Doc<"resorts"> } | { kind: "guide"; doc: Doc<"guides"> };
/** A business with what every payout step needs: its name and the account that owns it. */
export type Business = Kinded & { name: string; ownerId: Id<"profiles"> | null };
export const BUSINESS_TABLE = { restaurant: "restaurants", resort: "resorts", guide: "guides" } as const;

/** Adds the name and owner (a guide's are on their profile). */
export async function asBusiness(ctx: QueryCtx, b: Kinded): Promise<Business> {
  if (b.kind === "guide") return { ...b, name: (await ctx.db.get("profiles", b.doc.profileId))?.name ?? "Guide", ownerId: b.doc.profileId };
  return { ...b, name: b.doc.name, ownerId: b.doc.ownerId } as Business;
}

/** The business a reference points at, or null. */
export async function loadBusiness(ctx: QueryCtx, ref: BusinessRef): Promise<Business | null> {
  if (ref.kind === "restaurant") { const doc = await ctx.db.get("restaurants", ref.id); return doc ? await asBusiness(ctx, { kind: ref.kind, doc }) : null; }
  if (ref.kind === "resort") { const doc = await ctx.db.get("resorts", ref.id); return doc ? await asBusiness(ctx, { kind: ref.kind, doc }) : null; }
  const doc = await ctx.db.get("guides", ref.id);
  return doc ? await asBusiness(ctx, { kind: ref.kind, doc }) : null;
}

export const refOf = (b: Business): BusinessRef => ({ kind: b.kind, id: b.doc._id }) as BusinessRef;

export async function patchBusiness(ctx: MutationCtx, b: Business, fields: Partial<Pick<Doc<"resorts">, "payoutAccount" | "payoutsPaused" | "payoutAccountChangedAt">>) {
  if (b.kind === "restaurant") await ctx.db.patch("restaurants", b.doc._id, fields);
  else if (b.kind === "resort") await ctx.db.patch("resorts", b.doc._id, fields);
  else await ctx.db.patch("guides", b.doc._id, fields);
}

export type PayoutAccountInput = { method: "gcash" | "maya" | "bank"; accountName: string; accountNumber: string };

/** Trim and check a payout account (name 2–80 characters, number 4–40 digits, + or -). */
export function cleanPayoutAccount(a: PayoutAccountInput): PayoutAccountInput {
  const accountName = a.accountName.trim();
  const accountNumber = a.accountNumber.replace(/\s/g, "");
  if (accountName.length < 2 || accountName.length > 80 || !/^[0-9+-]{4,40}$/.test(accountNumber)) throw new ConvexError({ code: "invalid_payout" });
  return { method: a.method, accountName, accountNumber };
}

/** Until when payouts wait after an account change (null: not on hold). */
export function accountHoldUntil(changedAt: number | undefined, now = Date.now()): number | null {
  const until = changedAt === undefined ? null : changedAt + ACCOUNT_CHANGE_HOLD_MS;
  return until !== null && until > now ? until : null;
}

/**
 * Set or change where payouts go (restaurants and resorts). A first account is used at once; a
 * change holds payouts 48 hours and tells the owner and the admins, so a taken-over account cannot
 * redirect money quietly.
 */
export async function changePayoutAccount(ctx: MutationCtx, me: Doc<"profiles">, b: Business, a: PayoutAccountInput) {
  const r = b.doc;
  const { accountName, accountNumber } = cleanPayoutAccount(a);
  const before = r.payoutAccount;
  if (before && before.method === a.method && before.accountName === accountName && before.accountNumber === accountNumber) return;
  await patchBusiness(ctx, b, { payoutAccount: { method: a.method, accountName, accountNumber }, ...(before ? { payoutAccountChangedAt: Date.now() } : {}) });
  await audit(ctx, { tenantId: r.tenantId, actorId: me._id, action: "payout.set_account", entity: BUSINESS_TABLE[b.kind], entityId: r._id, detail: `${a.method} ••••${accountNumber.slice(-4)}${before ? ` (was ${before.method} ••••${before.accountNumber.slice(-4)})` : ""}` });
  if (before) {
    const body = `${b.name} changed its payout account from ${ACCOUNT_LABEL[before.method]} ••••${before.accountNumber.slice(-4)} to ${ACCOUNT_LABEL[a.method]} ••••${accountNumber.slice(-4)}. Payouts wait ${ACCOUNT_CHANGE_HOLD_MS / 3_600_000} hours.`;
    await notifyActiveRoles(ctx, r.tenantId, ["admin", "super_admin"], "Payout account changed", body);
    await addNotification(ctx, { tenantId: r.tenantId, profileId: me._id, title: "Payout account changed", body: `${body} If this was not you, contact Kadao now.` });
  }
}

