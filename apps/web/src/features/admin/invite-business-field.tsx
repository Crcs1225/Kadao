"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";

export type InviteBusiness = { claimId: string; newName: string };
export const NO_BUSINESS: InviteBusiness = { claimId: "", newName: "" };

/** What `sendInvite` takes for a resort or restaurant owner: a free listing to claim, or a new business name. */
export function inviteBusinessArgs(role: string, business: InviteBusiness) {
  if (role !== "resort" && role !== "restaurant") return {};
  if (business.claimId) return { claim: { kind: role, id: business.claimId } } as const;
  return business.newName.trim() ? { businessName: business.newName.trim() } : {};
}

/**
 * G-05: a resort or restaurant owner is invited for a business, either a free listing they take over (it keeps its
 * leads) or a new one they set up after accepting. Guides and drivers get their own profile.
 */
export function InviteBusinessField({ role, value, onChange }: { role: string; value: InviteBusiness; onChange: (next: InviteBusiness) => void }) {
  const kind = role === "resort" || role === "restaurant" ? role : null;
  const listings = useQuery(api.adminUsers.freeListings, kind ? { kind } : "skip");
  if (!kind) return null;
  return (
    <div className="grid gap-3">
      <label className="grid gap-1 text-sm font-semibold">Business
        <Select value={value.claimId || "none"} onValueChange={(v) => onChange({ ...value, claimId: (v === "none" ? "" : v) })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">New business (not on Kadao yet)</SelectItem>
          {(listings ?? []).map((l) => <SelectItem key={l.id} value={l.id}>{l.name} (free listing)</SelectItem>)}
        </SelectContent></Select>
      </label>
      {value.claimId
        ? <p className="text-sm text-muted">They become the owner of this listing when they accept. Its visits and inquiries stay with it.</p>
        : <label className="grid gap-1 text-sm font-semibold">Business name <span className="font-normal text-muted">(shown in the invite)</span>
            <Input maxLength={120} value={value.newName} onChange={(e) => onChange({ ...value, newName: e.target.value })} />
          </label>}
    </div>
  );
}
