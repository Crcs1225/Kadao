"use client";

import { dayText } from "@kadao/core";
import { AccountRequestsPanel } from "./account-requests-panel";
import { api } from "@kadao/backend/api";
import type { Role } from "@kadao/core";
import { useAction as useConvexAction, useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useParams } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { manilaToday } from "@/lib/format";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Card } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Alert, Pill } from "@/components/ui/console-ui";
import { dialogActions } from "@/components/ui/dialog-styles";

import { AdminDialog } from "./admin-dialog";
import { AdminLoadMore } from "./admin-pagination";
import { InviteBusinessField, inviteBusinessArgs, NO_BUSINESS, type InviteBusiness } from "./invite-business-field";
import { useAction } from "./use-action";
import { roleLabel } from "@/lib/role-labels";
import { Loading } from "@/components/ui/loading";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { DataTable, dataColumns } from "@/components/ui/data-table";

type User = NonNullable<FunctionReturnType<typeof api.adminUsers.detail>>;
type PersonalDetails = FunctionReturnType<typeof api.adminUsers.revealPersonalDetails>;
function useUsersDirectory() {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<Role | "all">("all");
  const [access, setAccess] = useState<"all" | "active" | "suspended" | "unlinked">("all");
  const filtered = Boolean(search.trim() || role !== "all" || access !== "all");
  const { results, status, loadMore } = usePaginatedQuery(api.adminUsers.list, {
    search: search.trim() || undefined,
    activeRole: role === "all" ? undefined : role,
    access: access === "all" ? undefined : access,
  }, { initialNumItems: 20 });
  return { search, setSearch, role, setRole, access, setAccess, filtered, results, status, loadMore };
}

const UsersDirectoryContext = createContext<ReturnType<typeof useUsersDirectory> | null>(null);

export function UsersDirectoryProvider({ children }: { children: ReactNode }) {
  const directory = useUsersDirectory();
  return <UsersDirectoryContext.Provider value={directory}>{children}</UsersDirectoryContext.Provider>;
}

export function UsersPanel({ inviteRole, inviteClaim }: { inviteRole?: Role; inviteClaim?: string }) {
  const profile = useQuery(api.me.profile);
  const directory = useContext(UsersDirectoryContext);
  if (!directory) throw new Error("Missing users directory provider");
  const { search, setSearch, role, setRole, access, setAccess, filtered, results, status, loadMore } = directory;
  return (
    <div className="space-y-5">
    {profile?.activeRole === "super_admin" && <UserInvitations initialRole={inviteRole} initialClaim={inviteClaim} />}
    <AccountRequestsPanel />
    <Card as="section" aria-labelledby="user-directory" className="overflow-hidden">
      <div className="border-b border-line px-5 py-6 sm:px-8">
        <h2 id="user-directory" className="text-lg font-bold">All accounts</h2>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="min-w-48 flex-1 text-sm font-semibold">Search
            <Input type="search" placeholder="Name or username" maxLength={160} value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <label className="text-sm font-semibold">Role
            <Select value={role} onValueChange={(v) => setRole(v as typeof role)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
              <SelectItem value="all">All roles</SelectItem>
              {Object.entries(roleLabel).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
            </SelectContent></Select>
          </label>
          <label className="text-sm font-semibold">Status
            <Select value={access} onValueChange={(v) => setAccess(v as typeof access)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="suspended">Suspended</SelectItem>
              <SelectItem value="unlinked">No sign-in yet</SelectItem>
            </SelectContent></Select>
          </label>
          {filtered && <Button type="button" variant="outline" onClick={() => { setSearch(""); setRole("all"); setAccess("all"); }}>Clear filters</Button>}
        </div>
      </div>
      <DataTable label="User directory" data={status === "LoadingFirstPage" ? undefined : results} columns={USER_COLUMNS} getRowId={(user) => user.id}
        complete={status === "Exhausted"} className="min-w-[30rem] [&_td]:px-5 [&_td]:py-4 [&_th]:px-5 [&_th]:py-3" loadingText={<Loading label="Searching users…" />}
        empty={status === "Exhausted" ? "No matching users." : "No matches in the users checked so far."} />
      <AdminLoadMore status={status} loadMore={loadMore} label="users" searching={filtered} automatic={!filtered} />
    </Card>
    </div>
  );
}

type DirectoryUser = FunctionReturnType<typeof api.adminUsers.list>["page"][number];
const userCol = dataColumns<DirectoryUser>();
const USER_COLUMNS = userCol.columns([
  userCol.accessor("name", { header: "Account", cell: ({ row: { original: user } }) => <><p className="font-semibold">{user.name}</p><p className="break-all text-xs text-muted">{user.username}</p></> }),
  userCol.accessor((user) => [user.activeRole, ...user.roles.filter((r) => r !== user.activeRole)].map((r) => roleLabel[r]).join(", "), { id: "role", header: "Roles" }),
  userCol.accessor((user) => user.suspended ? "Suspended" : user.linked ? "Active" : "No sign-in yet", {
    id: "access", header: "Status",
    cell: ({ row: { original: user }, getValue }) => <Pill tone={user.suspended ? "danger" : user.linked ? "success" : "neutral"}>{getValue()}</Pill>,
  }),
  userCol.display({
    id: "action", header: "Action", meta: { align: "right" },
    cell: ({ row: { original: user } }) => <Link href={`/admin/users/${user.id}`} className="whitespace-nowrap font-semibold text-primary hover:underline" aria-label={`View account for ${user.name}`}>View account</Link>,
  }),
]);
type Invite = FunctionReturnType<typeof api.adminUsers.listInvites>["page"][number];
const inviteCol = dataColumns<Invite>();
const INVITE_STATE: Record<string, string> = {
  sending: "Sending", pending: "Waiting for them", accepted: "Joined", expired: "Expired", revoked: "Cancelled", failed: "Not sent",
  delivery_unknown: "Not sure it arrived", access_removed: "Access removed",
};

function UserInvitations({ initialRole, initialClaim }: { initialRole?: Role; initialClaim?: string }) {
  const [open, setOpen] = useState(Boolean(initialRole));
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>(initialRole ?? "tourist");
  const [business, setBusiness] = useState<InviteBusiness>(initialClaim ? { ...NO_BUSINESS, claimId: initialClaim } : NO_BUSINESS);
  const [now, setNow] = useState(() => Date.now());
  const send = useConvexAction(api.adminUsers.sendInvite);
  const revoke = useMutation(api.adminUsers.revokeInvite);
  const remove = useMutation(api.adminUsers.removeInvitedRole);
  const checkDelivery = useConvexAction(api.adminUsers.checkInviteDelivery);
  const [removal, setRemoval] = useState<{ id: Parameters<typeof remove>[0]["inviteId"]; name: string; role: Role } | null>(null);
  const confirm = useConfirm();
  const delivery = useAction();
  const revocation = useAction();
  const { pending: revoking, run: runRevocation } = revocation;
  const inviteColumns = useMemo(() => {
    const stateOf = (invite: Invite) => {
      const awaiting = ["pending", "sending", "delivery_unknown"].includes(invite.status);
      return awaiting && invite.expiresAt <= now ? "expired" : invite.status;
    };
    const recipientOf = (invite: Invite) => invite.email ?? invite.name ?? "Email removed";
    return inviteCol.columns([
      inviteCol.accessor(recipientOf, { id: "email", header: "Email", meta: { className: "break-all whitespace-normal" } }),
      inviteCol.accessor((invite) => roleLabel[invite.role], { id: "role", header: "Role" }),
      inviteCol.accessor(stateOf, {
        id: "status", header: "Status",
        cell: ({ row: { original: invite } }) => {
          const state = stateOf(invite);
          const label = INVITE_STATE[state] ?? state;
          return (
            <>
              <Pill tone={state === "accepted" ? "success" : state === "failed" ? "danger" : "neutral"}>{label}</Pill>
              {invite.clerkRevocation === "failed" && <p className="mt-1 text-xs text-muted">The link in the email may still open, but it no longer gives access.</p>}
            </>
          );
        },
      }),
      inviteCol.display({
        id: "action", header: "Action",
        cell: ({ row: { original: invite } }) => {
          const state = stateOf(invite);
          const recipient = recipientOf(invite);
          return (
            <div className="flex flex-wrap gap-2">
              {state === "delivery_unknown" && <Button type="button" variant="outline" disabled={revoking}
                onClick={() => void runRevocation(() => checkDelivery({ inviteId: invite._id }))}>Check delivery</Button>}
              {(state === "pending" || state === "delivery_unknown") && <Button type="button" variant="outline" disabled={revoking}
                aria-label={`Cancel invitation for ${recipient}`}
                onClick={async () => {
                  if (await confirm({ title: `Cancel the invitation for ${recipient}?`, body: "The link in their email stops working. You can invite them again.", confirmLabel: "Cancel invitation", cancelLabel: "Keep it", danger: true })) void runRevocation(() => revoke({ inviteId: invite._id }));
                }}>Cancel</Button>}
              {invite.removable && <Button type="button" variant="outline" disabled={revoking}
                onClick={() => setRemoval({ id: invite._id, name: recipient, role: invite.role })}>Remove access</Button>}
            </div>
          );
        },
      }),
    ]);
  }, [now, revoking, confirm, runRevocation, checkDelivery, revoke]);
  const { results, status, loadMore } = usePaginatedQuery(api.adminUsers.listInvites, {}, { initialNumItems: 10 });

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <Card as="section" aria-labelledby="user-invites" className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 id="user-invites" className="text-lg font-bold">Invitations</h2>
        <Button type="button" onClick={() => setOpen(true)}>Invite someone</Button>
      </div>
      {revocation.error && <p role="alert" className="px-5 py-2 text-sm text-danger">{revocation.error}</p>}
      <DataTable label="Invitations" data={status === "LoadingFirstPage" ? undefined : results} columns={inviteColumns} getRowId={(invite) => invite._id}
        complete={status === "Exhausted"} className="min-w-[32rem] [&_td]:px-5 [&_td]:py-3 [&_th]:px-5 [&_th]:py-3" loadingText="Loading invitations..." empty="No invitations yet." />
      <AdminLoadMore status={status} loadMore={loadMore} label="invitations" />
      {removal && <AdminDialog title="Remove invited access" pending={revocation.pending} onClose={() => setRemoval(null)}>
        <p className="text-sm text-muted">Remove {roleLabel[removal.role]} access for {removal.name}?</p>
        {revocation.error && <p role="alert" className="text-sm text-danger">{revocation.error}</p>}
        <div className={dialogActions}>
          <Button type="button" variant="outline" disabled={revocation.pending} onClick={() => setRemoval(null)}>Cancel</Button>
          <Button type="button" disabled={revocation.pending} onClick={async () => {
            if (await revocation.run(() => remove({ inviteId: removal.id }))) setRemoval(null);
          }}>Remove access</Button>
        </div>
      </AdminDialog>}
      {open && <AdminDialog title="Invite someone" pending={delivery.pending} onClose={() => setOpen(false)}>
        <form className="space-y-4" onSubmit={async (event) => {
          event.preventDefault();
          if (await delivery.run(() => send({ email, role, ...inviteBusinessArgs(role, business) }))) {
            setEmail("");
            setRole("tourist");
            setBusiness(NO_BUSINESS);
            setOpen(false);
          }
        }}>
          <label className="block text-sm font-semibold">Email
            <Input type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <label className="block text-sm font-semibold">Role
            <Select value={role} onValueChange={(v) => { setRole(v as Role); setBusiness(NO_BUSINESS); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
              {Object.entries(roleLabel).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
            </SelectContent></Select>
          </label>
          {role !== "tourist" && <p className="text-sm text-muted">They can use this role on the live app as soon as they accept.</p>}
          <InviteBusinessField role={role} value={business} onChange={setBusiness} />
          {(role === "driver" || role === "guide") && <p className="text-sm text-muted">After they accept, they send their papers from the app before they can take jobs.</p>}
          {delivery.error && <p role="alert" className="text-sm text-danger">{delivery.error}</p>}
          <div className={dialogActions}>
            <Button type="button" variant="outline" disabled={delivery.pending} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={delivery.pending}>{delivery.pending ? "Sending..." : "Send invitation"}</Button>
          </div>
        </form>
      </AdminDialog>}
    </Card>
  );
}

export function UserDetail() {
  const { profileId } = useParams<{ profileId: string }>();
  return <UserDetailRecord key={profileId} profileId={profileId} />;
}

function UserDetailRecord({ profileId }: { profileId: string }) {
  const user = useQuery(api.adminUsers.detail, { profileId });
  const reveal = useMutation(api.adminUsers.revealPersonalDetails);
  const { pending: revealing, error: revealError, run: runReveal } = useAction();
  const [details, setDetails] = useState<PersonalDetails | null>(null);
  const [requestedSuspension, setRequestedSuspension] = useState<boolean | null>(null);
  const [resetting, setResetting] = useState(false);
  const [changingRoles, setChangingRoles] = useState(false);
  return (
    <div className="space-y-5">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem><BreadcrumbLink asChild><Link href="/admin/users" className="font-semibold text-primary">Users</Link></BreadcrumbLink></BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem><BreadcrumbPage>{user?.name ?? "Account"}</BreadcrumbPage></BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      {user === undefined ? <Loading label="Loading account…" /> : !user ? (
        <p className="text-sm text-muted">This account is unavailable.</p>
      ) : (
        <>
          <Card as="section" className="space-y-4 p-5 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-xl font-bold">{user.name}</h2><p className="break-all text-sm text-muted">{user.username}</p></div>
              <Pill tone={user.suspended ? "danger" : user.linked ? "success" : "neutral"}>{user.suspended ? "Suspended" : user.linked ? "Active" : "No sign-in yet"}</Pill>
            </div>
            <p className="text-sm"><span className="font-semibold">Roles</span> · {user.roles.map((role) => roleLabel[role]).join(", ")}</p>
            <div className="flex flex-wrap gap-2">
              {user.rolesChangeable && <Button type="button" aria-haspopup="dialog" onClick={() => setChangingRoles(true)}>Change roles</Button>}
              {user.detailsManageable && <Button type="button" aria-haspopup="dialog" variant="outline" disabled={revealing} onClick={() => void runReveal(async () => {
                setDetails(await reveal({ profileId: user.id }));
              })}>{revealing ? "Opening details…" : "View or edit profile details"}</Button>}
              {user.passwordResettable && <Button type="button" aria-haspopup="dialog" variant="outline" onClick={() => setResetting(true)}>Reset password</Button>}
              {user.manageable && (
                <Button type="button" aria-haspopup="dialog" variant={user.suspended ? "default" : "outline"} disabled={revealing} onClick={() => setRequestedSuspension(!user.suspended)}>
                  {user.suspended ? "Reactivate account" : "Suspend account"}
                </Button>
              )}
            </div>
            {revealError && <Alert>{revealError}</Alert>}
          </Card>
          {user.roles.includes("driver") ? (
            <LinkedRecord title="Driver" href="/admin/drivers" action="Open Drivers">
              {user.driver ? <p>{user.driver.licenseNo} · {user.driver.plate} · <span className="capitalize">{user.driver.status}</span></p> : <p>No driver record linked.</p>}
            </LinkedRecord>
          ) : null}
          {user.roles.includes("guide") ? (
            <LinkedRecord title="Guide" href="/admin/guides" action="Open Guides">
              {user.guide ? <p><span className="capitalize">{user.guide.status}</span>{user.guide.certificate ? ` · Certificate expires ${dayText(user.guide.certificate.expiresOn, true)}` : " · No certificate"}</p> : <p>No guide profile linked.</p>}
            </LinkedRecord>
          ) : null}
          {user.roles.includes("resort") ? (
            <LinkedRecord title="Stays" href="/admin/resorts" action="Open Stays">
              {user.resorts.length ? <ul className="space-y-1">{user.resorts.map((resort) => <li key={resort.id}>{resort.name} · <span className="capitalize">{resort.status}</span></li>)}</ul> : <p>No stays linked.</p>}
              {user.moreResorts ? <p>More are on the Stays page.</p> : null}
            </LinkedRecord>
          ) : null}
          {changingRoles && <ChangeRoles user={user} onClose={() => setChangingRoles(false)} />}
          {resetting && <ResetPassword user={user} onClose={() => setResetting(false)} />}
          {details && <EditProfileDetails profileId={user.id} details={details} onClose={() => setDetails(null)} />}
          {requestedSuspension !== null && <EditAccountAccess user={user} suspended={requestedSuspension} onClose={() => setRequestedSuspension(null)} />}
        </>
      )}
    </div>
  );
}

const ROLE_HINT: Partial<Record<Role, string>> = {
  tourist: "Books and travels. Always kept.",
  driver: "Fills in the driver form; you approve it on the Drivers page.",
  guide: "Fills in the guide form; you approve it on the Guides page.",
  resort: "Adds their place, or you choose them as the owner on the Stays page.",
  restaurant: "Adds their restaurant, or you choose them as the owner on the Restaurants page.",
  admin: "Sees customers, bookings and payments. Works at once.",
  super_admin: "Controls everything, including fees, roles and other admins. Works at once.",
  lgu_viewer: "Sees the town's reports only.",
  accountant: "Processes refunds.",
};

function ChangeRoles({ user, onClose }: { user: User; onClose: () => void }) {
  const save = useMutation(api.adminUsers.setRoles);
  const confirm = useConfirm();
  const { error, pending, run } = useAction();
  // The roles as they were when the dialog opened: the server refuses to overwrite someone else's change.
  const [before] = useState<Role[]>(user.roles);
  const [roles, setRoles] = useState<Role[]>(user.roles);
  const unchanged = roles.length === before.length && roles.every((r) => before.includes(r));
  // The dispatcher role is not used any more: shown only to take it away.
  const offered = (Object.keys(roleLabel) as Role[]).filter((r) => r !== "toda_dispatcher" || before.includes(r));
  return (
    <AdminDialog title={`Roles of ${user.name}`} pending={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={async (event) => {
        event.preventDefault();
        if (pending) return;
        const powerful = roles.filter((r) => (r === "admin" || r === "super_admin") && !before.includes(r)).map((r) => roleLabel[r]);
        if (powerful.length && !(await confirm({
          title: `Make ${user.name} ${powerful.join(" and ")}?`,
          body: `${user.username} will see customer and payment information right away. Only do this for someone you fully trust.`, confirmLabel: "Yes, give access",
        }))) return;
        if (await run(() => save({ profileId: user.id, roles, expected: before }))) onClose();
      }}>
        <p className="text-sm text-muted">Tick every role this person should have. They switch between them in their account.</p>
        <fieldset disabled={pending} className="space-y-3">
          <legend className="sr-only">Roles</legend>
          {offered.map((r) => (
            <label key={r} className="flex items-start gap-3 text-sm">
              <Checkbox className="mt-0.5" aria-label={roleLabel[r]} checked={roles.includes(r)} disabled={pending || (r === "tourist" && before.includes(r))}
                onCheckedChange={(on) => setRoles((now) => on === true ? [...now, r] : now.filter((x) => x !== r))} />
              <span><span className="font-semibold">{roleLabel[r]}</span>{ROLE_HINT[r] ? <span className="block text-xs text-muted">{ROLE_HINT[r]}</span> : null}</span>
            </label>
          ))}
        </fieldset>
        {error ? <Alert>{error}</Alert> : null}
        <div className={dialogActions}>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={pending || unchanged || !roles.length}>{pending ? "Saving…" : "Save roles"}</Button>
        </div>
      </form>
    </AdminDialog>
  );
}

/** The new password exists only in this dialog: it is not saved anywhere it can be read again. */
function ResetPassword({ user, onClose }: { user: { id: User["id"]; name: string; username: string }; onClose: () => void }) {
  const reset = useMutation(api.adminUsers.resetPassword);
  const { error, pending, run } = useAction();
  const [password, setPassword] = useState<string | null>(null);
  return (
    <AdminDialog title={password ? "New password" : `Reset the password of ${user.name}?`} pending={pending} onClose={onClose}>
      {password ? (
        <div className="space-y-3 text-sm">
          <p>Give this to {user.name}. It is shown only once.</p>
          <p className="rounded-2xl bg-cream p-4">Username <span className="font-bold">{user.username}</span><br />Password <span data-testid="new-password" className="select-all break-all font-mono text-lg font-bold">{password}</span></p>
          <p className="text-muted">Ask them to change it in their account after signing in.</p>
          <Button type="button" onClick={onClose}>Done</Button>
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          <p>First make sure you are really talking to {user.name}: call the mobile number on their account. Their old password stops working and they are signed out everywhere.</p>
          {error ? <Alert>{error}</Alert> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="destructive" disabled={pending} onClick={() => void run(async () => { setPassword(await reset({ profileId: user.id })); })}>{pending ? "Resetting…" : "Reset password"}</Button>
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          </div>
        </div>
      )}
    </AdminDialog>
  );
}

function LinkedRecord({ title, href, action, children }: { title: string; href: string; action: string; children: React.ReactNode }) {
  return (
    <Card as="section" className="space-y-3 p-5 sm:p-8">
      <h2 className="text-lg font-bold">{title}</h2>
      <div className="space-y-2 text-sm text-muted">{children}</div>
      <Link href={href} className="inline-block text-sm font-semibold text-primary hover:underline">{action}</Link>
    </Card>
  );
}

function EditProfileDetails({ profileId, details: user, onClose }: { profileId: User["id"]; details: PersonalDetails; onClose: () => void }) {
  const update = useMutation(api.adminUsers.updatePersonalDetails);
  const { error, pending, run } = useAction();
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  return (
    <AdminDialog title="Edit profile details" pending={pending} onClose={onClose}>
      <form className="space-y-4" onChange={(event) => {
        if (event.target instanceof HTMLInputElement) {
          const { name } = event.target;
          setChanged((current) => current[name] ? current : { ...current, [name]: true });
        }
      }} onSubmit={async (event) => {
        event.preventDefault();
        if (pending) return;
        const data = new FormData(event.currentTarget);
        const value = (name: string) => String(data.get(name) ?? "");
        const differs = (name: string, initial?: string | null) => changed[name] && value(name) !== (initial ?? "");
        if (await run(() => update({
          profileId, expected: user,
          ...(differs("name", user.name) ? { name: value("name") } : {}),
          ...(differs("phone", user.phone) ? { phone: value("phone") } : {}),
          ...(differs("birthday", user.birthday) ? { birthday: value("birthday") || null } : {}),
          ...(differs("street", user.address?.street) || differs("city", user.address?.city) || differs("province", user.address?.province)
            ? { address: { street: value("street"), city: value("city"), province: value("province") } } : {}),
          ...(differs("contactName", user.emergencyContact?.name) || differs("relationship", user.emergencyContact?.relationship) || differs("contactPhone", user.emergencyContact?.phone)
            ? { emergencyContact: { name: value("contactName"), relationship: value("relationship"), phone: value("contactPhone") } } : {}),
        }))) onClose();
      }}>
        <fieldset disabled={pending} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <ProfileInput label="Display name" name="name" defaultValue={user.name} required minLength={2} maxLength={80} />
            <ProfileInput label="Mobile number" name="phone" type="tel" defaultValue={user.phone ?? ""} maxLength={24} />
            <label className="grid min-w-0 gap-1 text-sm font-semibold">Birthday<DatePicker name="birthday" yearPicker max={manilaToday()} defaultValue={user.birthday ?? ""} /></label>
          </div>
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-2 font-semibold">Address</legend>
            <ProfileInput label="Street or barangay" name="street" defaultValue={user.address?.street} maxLength={160} />
            <ProfileInput label="Town or city" name="city" defaultValue={user.address?.city} maxLength={80} />
            <ProfileInput label="Province" name="province" defaultValue={user.address?.province} maxLength={80} />
          </fieldset>
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-2 font-semibold">Emergency contact</legend>
            <ProfileInput label="Contact name" name="contactName" defaultValue={user.emergencyContact?.name} maxLength={80} />
            <ProfileInput label="Relationship" name="relationship" defaultValue={user.emergencyContact?.relationship} maxLength={40} />
            <ProfileInput label="Contact mobile number" name="contactPhone" type="tel" defaultValue={user.emergencyContact?.phone} maxLength={24} />
          </fieldset>
        </fieldset>
        {error && <Alert>{error}</Alert>}
        <div className={dialogActions}>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save details"}</Button>
        </div>
      </form>
    </AdminDialog>
  );
}

function ProfileInput({ label, ...props }: React.ComponentProps<"input"> & { label: string }) {
  return <label className="grid min-w-0 gap-1 text-sm font-semibold">{label}<Input {...props} /></label>;
}

function EditAccountAccess({ user, suspended, onClose }: { user: User; suspended: boolean; onClose: () => void }) {
  const update = useMutation(api.adminUsers.update);
  const { error, pending, run } = useAction();
  const title = suspended ? "Suspend account" : "Reactivate account";
  return (
    <AdminDialog title={title} pending={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={async (event) => {
        event.preventDefault();
        if (pending) return;
        if (await run(() => update({ profileId: user.id, suspended }))) onClose();
      }}>
        <p className="text-sm text-muted">{suspended ? `Block ${user.name} from using Kadao until reactivated?` : `Restore Kadao access for ${user.name}?`}</p>
        {error ? <Alert>{error}</Alert> : null}
        <div className={dialogActions}>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" variant={suspended ? "destructive" : "default"} disabled={pending}>
            {pending ? "Saving…" : title}
          </Button>
        </div>
      </form>
    </AdminDialog>
  );
}
