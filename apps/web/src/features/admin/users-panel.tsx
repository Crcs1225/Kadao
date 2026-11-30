"use client";

import { api } from "@kadao/backend/api";
import type { Role } from "@kadao/core";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { Card } from "@/components/ui/card";
import { Alert, btn, field, Pill } from "@/components/ui/console-ui";

import { AdminDialog } from "./admin-dialog";
import { AdminLoadMore } from "./admin-pagination";
import { AdminTable, adminTableHeader, adminTableRows } from "./admin-table";
import { useAction } from "./use-action";
import { Loading } from "@/components/ui/loading";

type User = NonNullable<FunctionReturnType<typeof api.adminUsers.detail>>;
const roleLabel: Record<Role, string> = {
  tourist: "Tourist", driver: "Driver", guide: "Guide", resort: "Resort owner",
  restaurant: "Restaurant owner", toda_dispatcher: "TODA dispatcher", admin: "Admin", super_admin: "Super admin",
  lgu_viewer: "LGU viewer", accountant: "Accountant",
};

export function UsersPanel() {
  const { results, status, loadMore } = usePaginatedQuery(api.adminUsers.list, {}, { initialNumItems: 20 });
  return (
    <Card as="section" aria-labelledby="user-directory" className="overflow-hidden">
      <div className="border-b border-line px-5 py-6 sm:px-8">
        <h2 id="user-directory" className="text-lg font-bold">User directory</h2>
      </div>
      <AdminTable label="User directory" className="min-w-[30rem] [&_td]:px-5 [&_td]:py-4 [&_th]:px-5 [&_th]:py-3">
        <thead className={adminTableHeader}><tr>
          <th scope="col">Account</th><th scope="col">Active role</th><th scope="col">Access</th><th scope="col" className="text-right">Action</th>
        </tr></thead>
        <tbody className={adminTableRows}>
          {results.map((user) => (
            <tr key={user.id}>
              <td><p className="font-semibold">{user.name}</p><p className="break-all text-xs text-muted">{user.username}</p></td>
              <td>{roleLabel[user.activeRole]}</td>
              <td><Pill tone={user.suspended ? "danger" : user.linked ? "success" : "neutral"}>{user.suspended ? "Suspended" : user.linked ? "Active" : "Unlinked"}</Pill></td>
              <td className="text-right"><Link href={`/admin/users/${user.id}`} className="whitespace-nowrap font-semibold text-primary hover:underline" aria-label={`View account for ${user.name}`}>View account</Link></td>
            </tr>
          ))}
          {!results.length ? <tr><td colSpan={4} className="text-muted">{status === "LoadingFirstPage" ? "Loading users…" : "No users found."}</td></tr> : null}
        </tbody>
      </AdminTable>
      <AdminLoadMore status={status} loadMore={loadMore} label="users" />
    </Card>
  );
}

export function UserDetail() {
  const { profileId } = useParams<{ profileId: string }>();
  const user = useQuery(api.adminUsers.detail, { profileId });
  const [editing, setEditing] = useState<"name" | "access" | null>(null);
  return (
    <div className="space-y-5">
      <Link href="/admin/users" className="inline-block text-sm font-semibold text-primary hover:underline">Back to users</Link>
      {user === undefined ? <Loading label="Loading account…" /> : !user ? (
        <p className="text-sm text-muted">This account is unavailable.</p>
      ) : (
        <>
          <Card as="section" className="space-y-4 p-5 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-xl font-bold">{user.name}</h2><p className="break-all text-sm text-muted">{user.username}</p></div>
              <Pill tone={user.suspended ? "danger" : user.linked ? "success" : "neutral"}>{user.suspended ? "Suspended" : user.linked ? "Active" : "Unlinked"}</Pill>
            </div>
            <p className="text-sm"><span className="font-semibold">Roles</span> · {user.roles.map((role) => roleLabel[role]).join(", ")}</p>
            {user.manageable ? (
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-haspopup="dialog" className={btn.outline} onClick={() => setEditing("name")}>Edit display name</button>
                <button type="button" aria-haspopup="dialog" className={user.suspended ? btn.primary : btn.outline} onClick={() => setEditing("access")}>
                  {user.suspended ? "Reactivate account" : "Suspend account"}
                </button>
              </div>
            ) : <p className="text-sm text-muted">Administrator and current account changes are restricted here.</p>}
          </Card>
          {user.roles.includes("driver") ? (
            <LinkedRecord title="Driver" href="/admin/drivers" action="Open Driver Queue">
              {user.driver ? <p>{user.driver.todaMemberNo} · {user.driver.plate} · <span className="capitalize">{user.driver.status}</span></p> : <p>No driver record linked.</p>}
            </LinkedRecord>
          ) : null}
          {user.roles.includes("guide") ? (
            <LinkedRecord title="Guide" href="/admin/guides" action="Open Guides">
              {user.guide ? <p><span className="capitalize">{user.guide.status}</span>{user.guide.certificate ? ` · Certificate expires ${user.guide.certificate.expiresOn}` : " · No certificate"}</p> : <p>No guide profile linked.</p>}
            </LinkedRecord>
          ) : null}
          {user.roles.includes("resort") ? (
            <LinkedRecord title="Resort listings" href="/admin/resorts" action="Open Resorts">
              {user.resorts.length ? <ul className="space-y-1">{user.resorts.map((resort) => <li key={resort.id}>{resort.name} · <span className="capitalize">{resort.status}</span></li>)}</ul> : <p>No resort listings linked.</p>}
              {user.moreResorts ? <p>More listings are available on the Resorts page.</p> : null}
            </LinkedRecord>
          ) : null}
          {editing ? <EditAccount user={user} editing={editing} onClose={() => setEditing(null)} /> : null}
        </>
      )}
    </div>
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

function EditAccount({ user, editing, onClose }: { user: User; editing: "name" | "access"; onClose: () => void }) {
  const update = useMutation(api.adminUsers.update);
  const { error, pending, run } = useAction();
  const [name, setName] = useState(user.name);
  const [suspended] = useState(!user.suspended);
  const title = editing === "name" ? "Edit display name" : suspended ? "Suspend account" : "Reactivate account";
  return (
    <AdminDialog title={title} pending={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={async (event) => {
        event.preventDefault();
        if (pending) return;
        if (await run(() => update({ profileId: user.id, ...(editing === "name" ? { name } : { suspended }) }))) onClose();
      }}>
        {editing === "name" ? (
          <label className="grid gap-1 text-sm font-semibold">Display name
            <input className={field} required maxLength={80} disabled={pending} value={name} onChange={(event) => setName(event.target.value)} />
          </label>
        ) : <p className="text-sm text-muted">{suspended ? `Block ${user.name} from using Kadao until reactivated?` : `Restore Kadao access for ${user.name}?`}</p>}
        {error ? <Alert>{error}</Alert> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={btn.outline} disabled={pending} onClick={onClose}>Cancel</button>
          <button type="submit" className={editing === "access" && suspended ? btn.danger : btn.primary} disabled={pending || (editing === "name" && !name.trim())}>
            {pending ? "Saving…" : editing === "name" ? "Save name" : title}
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
