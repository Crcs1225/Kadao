import { ConvexError } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { audit } from "./audit";
import { notifyActiveRoles } from "./notify";
import { addNotification } from "./notifications";

/** A payout waits this long after the owner changes the payout account. */
export const ACCOUNT_CHANGE_HOLD_MS = 48 * 60 * 60 * 1000;
export const ACCOUNT_LABEL = { gcash: "GCash", maya: "Maya", bank: "bank account" } as const;

export type BusinessRef = { kind: "restaurant"; id: Id<"restaurants"> } | { kind: "resort"; id: Id<"resorts"> };
export type BusinessDoc = Doc<"restaurants"> | Doc<"resorts">;
export type Business = { kind: "restaurant"; doc: Doc<"restaurants"> } | { kind: "resort"; doc: Doc<"resorts"> };

export async function patchBusiness(ctx: MutationCtx, b: Business, fields: Partial<Pick<BusinessDoc, "payoutAccount" | "payoutsPaused" | "payoutAccountChangedAt">>) {
  if (b.kind === "restaurant") await ctx.db.patch("restaurants", b.doc._id, fields);
  else await ctx.db.patch("resorts", b.doc._id, fields);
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
  await audit(ctx, { tenantId: r.tenantId, actorId: me._id, action: "payout.set_account", entity: b.kind === "restaurant" ? "restaurants" : "resorts", entityId: r._id, detail: `${a.method} ••••${accountNumber.slice(-4)}${before ? ` (was ${before.method} ••••${before.accountNumber.slice(-4)})` : ""}` });
  if (before) {
    const body = `${r.name} changed its payout account from ${ACCOUNT_LABEL[before.method]} ••••${before.accountNumber.slice(-4)} to ${ACCOUNT_LABEL[a.method]} ••••${accountNumber.slice(-4)}. Payouts wait ${ACCOUNT_CHANGE_HOLD_MS / 3_600_000} hours.`;
    await notifyActiveRoles(ctx, r.tenantId, ["admin", "super_admin"], "Payout account changed", body);
    await addNotification(ctx, { tenantId: r.tenantId, profileId: me._id, type: "system", title: "Payout account changed", body: `${body} If this was not you, contact Kadao now.`, bookingId: null, read: false });
  }
}

