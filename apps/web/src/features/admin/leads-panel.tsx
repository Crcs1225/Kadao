"use client";

import { api } from "@kadao/backend/api";
import type { Role } from "@kadao/core";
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
import { manilaDateTime, manilaToday } from "@/lib/format";
import { roleLabel } from "@/lib/role-labels";

import { AdminDialog } from "./admin-dialog";
import { AdminLoadMore } from "./admin-pagination";
import { InviteBusinessField, inviteBusinessArgs, type InviteBusiness } from "./invite-business-field";
import { useAction } from "./use-action";

type Lead = FunctionReturnType<typeof api.partnerLeads.list>["page"][number];
type LeadAccount = Lead["accounts"][number];
type Status = Lead["status"];

const TABS: { id: Status; label: string }[] = [
  { id: "new", label: "New" }, { id: "contacted", label: "Called back" }, { id: "invited", label: "Invited" },
  { id: "account_created", label: "Account made" }, { id: "declined", label: "Declined" }, { id: "spam", label: "Spam" },
];
const KIND_LABEL: Record<Lead["kind"], string> = { driver: "Driver", boat: "Boat operator", guide: "Tour guide", resort: "Resort or stay", restaurant: "Restaurant", rental: "Vehicle rental", entertainment: "Band or entertainer", other: "Other business" };
/** The role an email invite gives, per kind (boat operators are drivers with a boat). */
const INVITE_ROLE = { driver: "driver", boat: "driver", guide: "guide", resort: "resort", restaurant: "restaurant", rental: null, entertainment: null, other: null } as const;
/** Where an admin makes the account by hand. */
const CREATE_AT = { driver: "/admin/drivers", boat: "/admin/drivers", guide: "/admin/applications", resort: "/admin/applications", restaurant: "/admin/applications", rental: "/admin/users", entertainment: "/admin/users", other: "/admin/users" } as const;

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
  const [giving, setGiving] = useState<{ lead: Lead; account: LeadAccount } | null>(null);
  return (
    <div className="space-y-5">
      <p className="max-w-3xl text-sm text-muted">Only tourists sign up themselves. Drivers, boat operators, guides and businesses send the request form on the Partners page or in the app. Call or text them, then invite them by email or make their account.</p>
      <WaitingCounts />
      <WeekendGuideMetrics />
      <Choices value={tab} aria-label="Show requests" className="flex flex-wrap gap-2">
        {TABS.map((t) => <Choice key={t.id} value={t.id} onClick={() => setTab(t.id)}>{t.label}</Choice>)}
      </Choices>
      {!rows.length ? <p className="rounded-[2rem] bg-white p-8 text-sm text-muted">{status === "LoadingFirstPage" ? "Loading requests…" : tab === "new" ? "No new requests." : "None yet."}</p> : null}
      <ul className="space-y-4">
        {rows.map((lead) => <LeadCard key={lead._id} lead={lead} superAdmin={superAdmin} onSet={(next) => setOpen({ lead, next })} onGive={(account) => setGiving({ lead, account })} />)}
      </ul>
      <AdminLoadMore status={status} loadMore={loadMore} label="requests" />
      {open ? <UpdateDialog {...open} superAdmin={superAdmin} onClose={() => setOpen(null)} /> : null}
      {giving ? <GiveRoleDialog {...giving} onClose={() => setGiving(null)} /> : null}
    </div>
  );
}

function WeekendGuideMetrics() {
  const since = new Date(Date.parse(manilaToday()) - 29 * 86_400_000).toISOString().slice(0, 10);
  const metrics = useQuery(api.weekendGuide.metrics, { since });
  return (
    <section className="space-y-3 rounded-3xl border border-line bg-white p-5">
      <h2 className="font-bold">Bolinao Weekend Guide · Last 30 days</h2>
      {metrics ? <>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
          <div><dt>Guide requests</dt><dd className="font-bold">{metrics.leads}</dd></div>
          <div><dt>Confirmed updates</dt><dd className="font-bold">{metrics.confirmed}</dd></div>
          {metrics.clicks.map(({ destination, count }) => <div key={destination}><dt className="first-letter:uppercase">{destination} clicks</dt><dd className="font-bold">{count}</dd></div>)}
        </dl>
        {metrics.sources.length ? <ul className="space-y-1 border-t border-line pt-3 text-sm text-muted">
          {metrics.sources.map(({ label, count }) => <li key={label}>{label} · {count}</li>)}
        </ul> : null}
      </> : <p className="text-sm text-muted">Loading guide totals…</p>}
    </section>
  );
}

function LeadCard({ lead, superAdmin, onSet, onGive }: { lead: Lead; superAdmin: boolean; onSet: (next: Status) => void; onGive: (account: LeadAccount) => void }) {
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
      {lead.accounts.length ? <LeadAccounts lead={lead} superAdmin={superAdmin} onGive={onGive} /> : null}
      {lead.message ? <p className="mt-4 whitespace-pre-line border-t border-line pt-4 text-sm text-ink">{lead.message}</p> : null}
      {lead.note ? <p className="mt-3 rounded-2xl bg-cream p-3 text-sm text-ink"><b>Note:</b> {lead.note}{lead.handledByName ? <span className="text-muted"> · {lead.handledByName}{lead.handledAt ? `, ${manilaDateTime(lead.handledAt)}` : ""}</span> : null}</p> : null}
    </li>
  );
}

/** The person already uses Kadao: give that account the role instead of making a second one. */
function LeadAccounts({ lead, superAdmin, onGive }: { lead: Lead; superAdmin: boolean; onGive: (account: LeadAccount) => void }) {
  const role = INVITE_ROLE[lead.kind];
  return (
    <section aria-label={`Kadao accounts of ${lead.name}`} className="mt-4 rounded-2xl bg-primary-soft p-4 text-sm text-ink">
      <h3 className="font-bold">Already on Kadao</h3>
      <ul className="mt-2 space-y-3">
        {lead.accounts.map((a) => {
          const has = role !== null && a.roles.includes(role);
          return (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 basis-56">
                <Link href={`/admin/users/${a.id}`} className="font-semibold text-primary underline">{a.name}</Link>
                <p className="break-all text-muted">{a.username}</p>
                <p className="text-xs text-muted">{a.samePhone && a.sameEmail ? "Same mobile number and email" : a.samePhone ? "Same mobile number" : "Same email"} · {a.roles.map((r) => roleLabel[r]).join(", ")}{a.suspended ? " · Suspended" : ""}</p>
              </div>
              {has ? <p className="font-semibold">Has the {roleLabel[role].toLowerCase()} role. Press Account made to close the request.</p>
                : role && a.canGiveRole ? <Button type="button" onClick={() => onGive(a)}>Give {roleLabel[role].toLowerCase()} role</Button>
                : role && !superAdmin ? <p className="text-muted">A super admin can give this account the role.</p> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What the person has to do after they get the role. */
const NEXT_STEP: Partial<Record<Role, string>> = {
  driver: "Kadao tells them to send the driver form with their license and OR/CR. Check it in Applications: they get rides only after you approve.",
  guide: "Kadao tells them to send the guide form. Check it in Applications: tourists can book them only after you approve.",
};

function GiveRoleDialog({ lead, account, onClose }: { lead: Lead; account: LeadAccount; onClose: () => void }) {
  const setRoles = useMutation(api.adminUsers.setRoles);
  const update = useMutation(api.partnerLeads.update);
  const { error, pending, run } = useAction();
  const role = INVITE_ROLE[lead.kind];
  if (!role) return null;
  const label = roleLabel[role].toLowerCase();
  return (
    <AdminDialog title={`Give ${account.name} the ${label} role?`} pending={pending} onClose={onClose}>
      <div className="space-y-4 text-sm text-ink">
        <p>Account: <b className="break-all">{account.username}</b></p>
        <p>Call {lead.phone} first and make sure this account is really theirs. Anyone can type a number in the form.</p>
        <p>They keep their trips and get the new role too. {NEXT_STEP[role] ?? "They switch to it in their account."}{lead.kind === "boat" ? " Then set their vehicle to Boat on the Drivers page." : ""}</p>
        {error ? <Alert>{error}</Alert> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="button" disabled={pending} onClick={() => void run(async () => {
            await setRoles({ profileId: account.id, roles: [...account.roles, role], expected: account.roles });
            await update({ leadId: lead._id, status: "account_created" });
            onClose();
          })}>{pending ? "Saving…" : `Give ${label} role`}</Button>
        </div>
      </div>
    </AdminDialog>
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
            <p className="text-sm text-ink">Kadao emails an invite to <b className="break-all">{lead.email}</b>. They make a password and their {role === "driver" ? "driver" : role} dashboard opens.{lead.kind === "boat" ? " Then set their vehicle to Boat on the Drivers page." : ""}</p>
            {role ? <InviteBusinessField role={role} value={business} onChange={setBusiness} /> : null}
          </>
        ) : next === "account_created" ? (
          <p className="text-sm text-ink">Make the account first: <Link href={CREATE_AT[lead.kind]} className="font-bold text-primary underline">open {CREATE_AT[lead.kind] === "/admin/drivers" ? "Drivers" : CREATE_AT[lead.kind] === "/admin/users" ? "Users" : "Applications"}</Link>{lead.kind === "boat" ? " and choose Boat as the vehicle" : ""}. Then mark the request here.</p>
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

/**
 * "Notify me" for coming-soon services (decided 2026-12-14): admins see only how many people wait, never their
 * emails. A super admin sends the one launch email when the service opens.
 */
function WaitingCounts() {
  const data = useQuery(api.serviceWaitlist.counts, {});
  const start = useMutation(api.serviceWaitlist.startLaunch);
  const { error, pending, run } = useAction();
  const [confirm, setConfirm] = useState<null | { service: "rentals" | "entertainment"; name: string; waiting: number }>(null);
  if (!data) return null;
  return (
    <section aria-label="Waiting for coming-soon services" className="rounded-[2rem] bg-white p-5 shadow-soft">
      <h2 className="font-bold text-ink">Waiting for coming-soon services</h2>
      <p className="mt-1 text-sm text-muted">Tourists who confirmed &quot;Notify me&quot;. Each gets one email when the service opens, then their address is deleted.</p>
      <ul className="mt-3 flex flex-wrap gap-3">
        {data.services.map((s) => (
          <li key={s.service} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line px-4 py-3">
            <span className="text-sm text-ink"><b>{s.name}</b>: {s.waiting} waiting</span>
            {s.launch && !s.launch.done ? <Pill tone="primary">Launch email going out · {s.launch.sent} sent</Pill>
              : s.launch?.done ? <Pill tone="success">Launch email sent to {s.launch.sent}</Pill> : null}
            {data.superAdmin && s.waiting > 0 && !(s.launch && !s.launch.done)
              ? <Button type="button" variant="outline" size="sm" onClick={() => setConfirm(s)}>Send launch email</Button> : null}
          </li>
        ))}
      </ul>
      {confirm ? (
        <AdminDialog title={`Send the ${confirm.name} launch email?`} pending={pending} onClose={() => setConfirm(null)}>
          <p className="text-sm text-ink">Only do this when {confirm.name} is open on Kadao. {confirm.waiting} people get one email each, within the daily email limit (over several days if needed), and then their addresses are deleted. This cannot be undone.</p>
          {error ? <Alert>{error}</Alert> : null}
          <div className="mt-4 flex flex-wrap gap-3">
            <Button type="button" disabled={pending} onClick={() => run(async () => { await start({ service: confirm.service }); setConfirm(null); })}>{pending ? "Starting…" : "Send launch email"}</Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirm(null)}>Cancel</Button>
          </div>
        </AdminDialog>
      ) : null}
    </section>
  );
}
