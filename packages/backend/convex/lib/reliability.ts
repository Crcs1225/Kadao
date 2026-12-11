import { PARTNER_STRIKES, partnerNeedsReview, type PartnerStrikeType } from "@kadao/core";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { notifyActiveRoles } from "./notify";
import { notifyBooking } from "./notifications";

type Partner = Doc<"partnerStrikes">["partner"];
const DAY = 86_400_000;
const PAGE = { resort: "Resorts", restaurant: "Restaurants", guide: "Guides" } as const;

/** Strikes in the review window (core PARTNER_STRIKES), for the admin pages. */
export async function recentStrikes(ctx: QueryCtx, partnerId: Partner["id"], now = Date.now()) {
  const rows = await ctx.db.query("partnerStrikes")
    .withIndex("by_partnerId_and_occurredAt", (q) => q.eq("partner.id", partnerId).gte("occurredAt", now - PARTNER_STRIKES.days * DAY))
    .take(50);
  return rows.filter((r) => !r.excused).length;
}

/** Records a strike; from the threshold on, every new one alerts the admins to review the partner. */
async function recordPartnerStrike(ctx: MutationCtx, tenantId: Id<"tenants">, partner: Partner, name: string, type: PartnerStrikeType, booking: string) {
  const now = Date.now();
  await ctx.db.insert("partnerStrikes", { tenantId, partner, type, booking, occurredAt: now });
  const strikes = await recentStrikes(ctx, partner.id, now);
  if (!partnerNeedsReview(strikes)) return;
  await notifyActiveRoles(ctx, tenantId, ["admin", "super_admin"], "Partner to review",
    `${name} cancelled or did not answer ${strikes} bookings in the last ${PARTNER_STRIKES.days} days. Review them in ${PAGE[partner.kind]}.`);
}

type Notice = { to: Id<"profiles"> | null | undefined; title: string; body: string };

/**
 * A partner let a customer down (cancelled after accepting, did not answer, did not prepare a paid order): the people
 * concerned are told and the partner gets a strike, together, so no path does one and forgets the other (2026-12-11).
 */
export async function partnerLetDown(ctx: MutationCtx, l: { tenantId: Id<"tenants">; partner: Partner; name: string; type: PartnerStrikeType; booking: string; notices: Notice[] }) {
  for (const n of l.notices) if (n.to) await notifyBooking(ctx, l.tenantId, n.to, n.title, n.body);
  await recordPartnerStrike(ctx, l.tenantId, l.partner, l.name, l.type, l.booking);
}
