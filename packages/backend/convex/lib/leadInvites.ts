import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/**
 * An access request follows the invite sent for it (decided 2026-12-14): sent → Invited, accepted → Account
 * made, expired unused → back to Called back with a note so an admin can send it again.
 */
export async function leadFollowsInvite(ctx: MutationCtx, leadId: Id<"partnerLeads"> | undefined, event: "sent" | "accepted" | "expired", inviteId?: Id<"accountInvites">) {
  if (!leadId) return;
  const lead = await ctx.db.get("partnerLeads", leadId);
  if (!lead || lead.status === "spam" || lead.status === "declined") return;
  const now = Date.now();
  if (event === "sent") await ctx.db.patch("partnerLeads", leadId, { status: "invited", inviteBounced: false, handledAt: now, ...(inviteId ? { lastInviteId: inviteId } : {}) });
  else if (event === "accepted") await ctx.db.patch("partnerLeads", leadId, { status: "account_created", handledAt: now });
  // An older invite running out does not undo a newer one that is still waiting.
  else if (lead.status === "invited" && (!lead.lastInviteId || !inviteId || lead.lastInviteId === inviteId)) {
    const note = [lead.note, "Invite expired: send it again."].filter(Boolean).join("\n").slice(0, 1000);
    await ctx.db.patch("partnerLeads", leadId, { status: "contacted", note, handledAt: now });
  }
}
