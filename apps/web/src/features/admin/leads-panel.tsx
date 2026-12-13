"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useAction as useConvexAction, useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Mail, MessageSquare, Phone } from "lucide-react";
import { useState } from "react";

import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { Button } from "@/components/ui/button";
import { Choice, Choices } from "@/components/ui/choices";
import { Alert, Pill } from "@/components/ui/console-ui";
import { Textarea } from "@/components/ui/textarea";
import { manilaDateTime } from "@/lib/format";

import { AdminDialog } from "./admin-dialog";
import { AdminLoadMore } from "./admin-pagination";
import { InviteBusinessField, inviteBusinessArgs, type InviteBusiness } from "./invite-business-field";
import { useAction } from "./use-action";

type Lead = FunctionReturnType<typeof api.partnerLeads.list>["page"][number];
type Status = Lead["status"];

const TABS: { id: Status; label: string }[] = [
  { id: "new", label: "New" }, { id: "contacted", label: "Called back" }, { id: "invited", label: "Invited" },
  { id: "account_created", label: "Account made" }, { id: "declined", label: "Declined" }, { id: "spam", label: "Spam" },
];
const KIND_LABEL: Record<Lead["kind"], string> = { driver: "Driver", boat: "Boat operator", guide: "Tour guide", resort: "Resort or stay", restaurant: "Restaurant", other: "Other business" };
/** The role an email invite gives, per kind (boat operators are drivers with a boat). */
const INVITE_ROLE = { driver: "driver", boat: "driver", guide: "guide", resort: "resort", restaurant: "restaurant", other: null } as const;
/** Where an admin makes the account by hand. */
const CREATE_AT = { driver: "/admin/drivers", boat: "/admin/drivers", guide: "/admin/applications", resort: "/admin/applications", restaurant: "/admin/applications", other: "/admin/users" } as const;

/**
 * Access requests (decided 2026-12-13): people who want to work with Kadao send the public form; admins call them
 * back, then invite them by email or make their account, and note what was agreed.
 */
export function LeadsPanel() {
  const [tab, setTab] = useState<Status>("new");
  const { results: rows, status, loadMore } = usePaginatedQuery(api.partnerLeads.list, { status: tab }, { initialNumItems: 10 });
  const profile = useQuery(api.me.profile, {});
  const superAdmin = profile?.activeRole === "super_admin";
  const [open, setOpen] = useState<{ lead: Lead; next: Status } | null>(null);
  return (
    <div className="space-y-5">
      <p className="max-w-3xl text-sm text-muted">Only tourists sign up themselves. Drivers, boat operators, guides and businesses send the request form on the Partners page or in the app. Call or text them, then invite them by email or make their account.</p>
      <Choices value={tab} aria-label="Show requests" className="flex flex-wrap gap-2">
        {TABS.map((t) => <Choice key={t.id} value={t.id} onClick={() => setTab(t.id)}>{t.label}</Choice>)}
      </Choices>
      {!rows.length ? <p className="rounded-[2rem] bg-white p-8 text-sm text-muted">{status === "LoadingFirstPage" ? "Loading requests…" : tab === "new" ? "No new requests." : "None yet."}</p> : null}
      <ul className="space-y-4">
        {rows.map((lead) => <LeadCard key={lead._id} lead={lead} superAdmin={superAdmin} onSet={(next) => setOpen({ lead, next })} />)}
      </ul>
      <AdminLoadMore status={status} loadMore={loadMore} label="requests" />
      {open ? <UpdateDialog {...open} superAdmin={superAdmin} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

function LeadCard({ lead, superAdmin, onSet }: { lead: Lead; superAdmin: boolean; onSet: (next: Status) => void }) {
  const closed = lead.status === "invited" || lead.status === "account_created" || lead.status === "declined" || lead.status === "spam";
  return (
    <li className="rounded-[2rem] border border-line bg-white p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-lg font-bold text-ink">{lead.name} <Pill tone="primary">{KIND_LABEL[lead.kind]}</Pill></p>
          {lead.businessName ? <p className="text-sm font-semibold text-ink">{lead.businessName}</p> : null}
          <p className="text-sm text-muted">Sent {manilaDateTime(lead.submittedAt)}</p>
          {lead.status === "invited" && lead.inviteBounced ? <p className="mt-1 text-sm font-semibold text-danger">The invite email bounced: check the address, then send it again.</p> : null}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
            <a href={`tel:${lead.phone}`} className="inline-flex min-h-9 items-center gap-1 text-primary"><Phone size={14} aria-hidden />{lead.phone}</a>
            <a href={`sms:${lead.phone}`} className="inline-flex min-h-9 items-center gap-1 text-primary"><MessageSquare size={14} aria-hidden />Text</a>
            {lead.email ? <a href={`mailto:${lead.email}?subject=${encodeURIComponent("Working with Kadao")}`} className="inline-flex min-h-9 items-center gap-1 break-all text-primary"><Mail size={14} aria-hidden />{lead.email}</a> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {lead.status === "new" ? <Button type="button" onClick={() => onSet("contacted")}>Called back</Button> : null}
          {!closed ? (
            <>
              {superAdmin && lead.email && INVITE_ROLE[lead.kind] ? <Button type="button" variant="outline" onClick={() => onSet("invited")}>Send invite</Button> : null}
              <Button type="button" variant="outline" onClick={() => onSet("account_created")}>Account made</Button>
              <Button type="button" variant="outline" onClick={() => onSet("declined")}>Decline</Button>
              <Button type="button" variant="ghost" onClick={() => onSet("spam")}>Spam</Button>
            </>
          ) : <Button type="button" variant="outline" onClick={() => onSet("contacted")}>Reopen</Button>}
        </div>
      </div>
      {lead.message ? <p className="mt-4 whitespace-pre-line border-t border-line pt-4 text-sm text-ink">{lead.message}</p> : null}
      {lead.note ? <p className="mt-3 rounded-2xl bg-cream p-3 text-sm text-ink"><b>Note:</b> {lead.note}{lead.handledByName ? <span className="text-muted"> · {lead.handledByName}{lead.handledAt ? `, ${manilaDateTime(lead.handledAt)}` : ""}</span> : null}</p> : null}
    </li>
  );
}

const TITLE: Record<Status, string> = { new: "Back to new", contacted: "Called back", invited: "Send an invite", account_created: "Account made", declined: "Decline the request", spam: "Mark as spam" };

function UpdateDialog({ lead, next, superAdmin, onClose }: { lead: Lead; next: Status; superAdmin: boolean; onClose: () => void }) {
  const update = useMutation(api.partnerLeads.update);
  const sendInvite = useConvexAction(api.adminUsers.sendInvite);
  const { error, pending, run } = useAction();
  const [note, setNote] = useState(lead.note ?? "");
  const [business, setBusiness] = useState<InviteBusiness>({ claimId: "", newName: lead.businessName ?? "" });
  const role = INVITE_ROLE[lead.kind];
  const invite = next === "invited" && superAdmin && lead.email && role;
  return (
    <AdminDialog title={`${TITLE[next]}: ${lead.name}`} pending={pending} onClose={onClose}>
      <div className="space-y-4">
        {next === "invited" ? (
          <>
            <p className="text-sm text-ink">Kadao emails an invite to <b className="break-all">{lead.email}</b>. They make a password and their {role === "driver" ? "driver" : role} dashboard opens.{lead.kind === "boat" ? " Then set their vehicle to Boat on the Driver Queue page." : ""}</p>
            {role ? <InviteBusinessField role={role} value={business} onChange={setBusiness} /> : null}
          </>
        ) : next === "account_created" ? (
          <p className="text-sm text-ink">Make the account first: <Link href={CREATE_AT[lead.kind]} className="font-bold text-primary underline">open {CREATE_AT[lead.kind] === "/admin/drivers" ? "Driver Queue" : CREATE_AT[lead.kind] === "/admin/users" ? "Users" : "Applications"}</Link>{lead.kind === "boat" ? " and choose Boat as the vehicle" : ""}. Then mark the request here.</p>
        ) : next === "declined" ? (
          <p className="text-sm text-ink">Say why in the note. Tell them yourself by phone or text: Kadao does not message them.</p>
        ) : next === "spam" ? (
          <p className="text-sm text-ink">Later requests from this phone number or email go straight to Spam, and admins are not told. Spam is deleted after 30 days.</p>
        ) : null}
        <label className="grid gap-1 text-sm font-semibold text-ink">
          Note {next === "declined" ? "" : <span className="font-normal text-muted">(optional)</span>}
          <Textarea className="h-24 py-2" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you agreed, the username you made, when to call again…" />
        </label>
        {error ? <Alert>{error}</Alert> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="button" disabled={pending || (next === "declined" && !note.trim())} onClick={() => void run(async () => {
            if (invite) await sendInvite({ email: lead.email!, role, leadId: lead._id as Id<"partnerLeads">, ...inviteBusinessArgs(role, business) });
            await update({ leadId: lead._id as Id<"partnerLeads">, status: next, note });
            onClose();
          })}>{pending ? "Saving…" : invite ? "Send invite" : "Save"}</Button>
        </div>
      </div>
    </AdminDialog>
  );
}
