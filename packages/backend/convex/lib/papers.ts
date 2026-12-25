import { dayText, latestPaperExpiry, MAX_DOCUMENT_BYTES, PAPER_MAX_YEARS, permitNoticeDue, RETENTION_DAYS } from "@kadao/core";
import { ConvexError } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { attachOwnedUpload } from "../media";
import { notifyBooking } from "./notifications";
import { notifyActiveRoles } from "./notify";
import { isStayDate } from "./stayInventory";
import { DAY_MS, localDate } from "./time";

/**
 * One process for the papers of partners (decided 2026-12-25): resort permits, restaurant permits or clearances, and
 * the extra papers of Kadao Trusted. Sent, decided, reminded and deleted by the same rules; each kind keeps its own
 * place in the database and its own words. A driver's license and OR/CR are apart: staff record them.
 */

/** Today or later, and at most the years ahead this paper can run (a typo like 2207 is refused). */
export function requireExpiry(day: string | undefined, paper: keyof typeof PAPER_MAX_YEARS): asserts day is string {
  const today = localDate(Date.now());
  if (!day || !isStayDate(day) || day < today || day > latestPaperExpiry(today, PAPER_MAX_YEARS[paper])) {
    throw new ConvexError({ code: paper === "permit" ? "invalid_permit_expiry" : "invalid_paper_expiry" });
  }
}

/** Deletes a paper's file, when there is one and it is still there. */
export async function deletePaperFile(ctx: MutationCtx, id: Id<"_storage"> | undefined) {
  if (id && (await ctx.db.system.get("_storage", id))) await ctx.storage.delete(id);
}

/** Takes the photo or PDF a partner sent; the file it replaces is deleted. */
export async function takePaperFile(ctx: MutationCtx, me: Doc<"profiles">, purpose: "resort_permit" | "restaurant_permit" | "trust_paper", fileId: Id<"_storage">, replaces?: Id<"_storage">) {
  const meta = await ctx.db.system.get("_storage", fileId);
  const type = meta?.contentType ?? "";
  if (!meta || meta.size > MAX_DOCUMENT_BYTES || !(type.startsWith("image/") || type === "application/pdf")) throw new ConvexError({ code: "invalid_permit_file" });
  // Sent again with the same file (another date): it is attached already.
  if (replaces === fileId) return;
  await attachOwnedUpload(ctx, fileId, me._id, purpose);
  await deletePaperFile(ctx, replaces);
}

export const tellAdmins = (ctx: MutationCtx, tenantId: Id<"tenants">, title: string, body: string) => notifyActiveRoles(ctx, tenantId, ["admin", "super_admin"], title, body);

/** A paper can lapse while it waits: then it is sent back, not accepted. */
export function requireNotLapsed(expiresOn: string) {
  if (expiresOn < localDate(Date.now())) throw new ConvexError({ code: "permit_upload_expired" });
}

/** Why a paper is sent back; the partner reads it. */
export function rejectionNote(text: string | undefined) {
  const note = (text ?? "").trim();
  if (note.length < 3 || note.length > 300) throw new ConvexError({ code: "invalid_reason" });
  return note;
}

/**
 * The notice due today for a paper on file, if any: 30, 7 and 1 days before it expires, and when it lapsed (then the
 * admins are told too). Returns the key to remember, so a notice goes once; null when nothing is due.
 */
export async function remindPaper(ctx: MutationCtx, p: {
  tenantId: Id<"tenants">; ownerId: Id<"profiles"> | null; owner: string; label: string; expiresOn: string; lastNotice: string | undefined;
  /** What the owner reads after the date: before it expires, and once it has. */
  renew: string; lapsed: string; lapsedForAdmins: string;
}) {
  const due = permitNoticeDue(p.expiresOn, localDate(Date.now()));
  const key = `${p.expiresOn}:${due}`;
  if (due === null || p.lastNotice === key) return null;
  const until = dayText(p.expiresOn, true);
  const profile = p.ownerId ? await ctx.db.get("profiles", p.ownerId) : null;
  if (profile && !profile.suspended && !profile.deletedAt) {
    if (due === "expired") await notifyBooking(ctx, p.tenantId, profile._id, `${p.label} expired`, `It expired on ${until}. ${p.lapsed}`);
    else await notifyBooking(ctx, p.tenantId, profile._id, `${p.label} expires in ${due} ${due === 1 ? "day" : "days"}`, `It is on file until ${until}. ${p.renew}`);
  }
  if (due === "expired") await tellAdmins(ctx, p.tenantId, `${p.label} expired: ${p.owner}`, p.lapsedForAdmins);
  return key;
}

/** Papers that expired before this day have their file deleted: it holds personal data and proves nothing any more. */
export const expiredPapersBefore = () => localDate(Date.now() - RETENTION_DAYS.expiredPapers * DAY_MS);

type Permits = { permit?: { expiresOn: string | null } | null; permitFileId?: Id<"_storage">; permitUpload?: { fileId: Id<"_storage">; expiresOn: string } };

/** The change that takes long-expired permit files off a listing (the date on file stays), or null when there is none. */
export async function dropExpiredPermitFiles(ctx: MutationCtx, listing: Permits) {
  const before = expiredPapersBefore();
  const change: { permitFileId?: undefined; permitUpload?: undefined } = {};
  if (listing.permitFileId && listing.permit?.expiresOn && listing.permit.expiresOn < before) {
    await deletePaperFile(ctx, listing.permitFileId);
    change.permitFileId = undefined;
  }
  if (listing.permitUpload && listing.permitUpload.expiresOn < before) {
    await deletePaperFile(ctx, listing.permitUpload.fileId);
    change.permitUpload = undefined;
  }
  return "permitFileId" in change || "permitUpload" in change ? change : null;
}
