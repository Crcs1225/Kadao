"use client";

import { api } from "@kadao/backend/api";
import { useAction as useConvexAction, useMutation, useQuery } from "convex/react";
import { MoreHorizontal, Plus } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Choice, Choices } from "@/components/ui/choices";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Alert, Pill } from "@/components/ui/console-ui";
import { Input } from "@/components/ui/input";
import { NavigationLink } from "@/components/ui/navigation-link";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

import { AdminDialog } from "./admin-dialog";
import { preparePhoto } from "@/lib/photo";
import { ListingPhotos, type NewPhoto } from "./listing-photos";
import { useAction } from "./use-action";

/**
 * Staff manage stays and restaurants by hand (decided 2026-12-15): the super admin adds, edits and deletes free
 * listings and takes an owner off; admins who verify partners link an owner's account. Used on the Resorts and
 * Restaurants pages.
 */

export type ListingKind = "resort" | "restaurant";
export type Ownership = "all" | "free" | "owned";
export type ListingOwner = { name: string; username: string } | null;

/** What the edit form starts from: a row of the admin page, or nothing for a new listing. */
export type ListingFields = {
  name: string;
  description: string;
  stayType?: "resort" | "hotel" | "transient";
  cuisine?: string;
  address?: string;
  openingHours?: string;
  location?: { lat: number; lng: number } | null;
  phone?: string | null;
  facebookUrl?: string;
  instagramUrl?: string;
  websiteUrl?: string;
  businessEmail?: string;
};

const NOUN = { resort: "stay", restaurant: "restaurant" } as const;

export function useIsSuperAdmin() {
  const profile = useQuery(api.me.profile, {});
  return profile?.activeRole === "super_admin" && !profile.suspended;
}

export function OwnershipFilter({ value, onChange }: { value: Ownership; onChange: (next: Ownership) => void }) {
  return (
    <Choices value={value} aria-label="Owner" className="flex flex-wrap gap-2">
      <Choice value="all" onClick={() => onChange("all")}>All</Choice>
      <Choice value="free" onClick={() => onChange("free")}>Free listings</Choice>
      <Choice value="owned" onClick={() => onChange("owned")}>Has owner</Choice>
    </Choices>
  );
}

export function OwnerPill({ owner }: { owner: ListingOwner }) {
  return owner ? <Pill tone="success">Has owner</Pill> : <Pill tone="primary">Free listing</Pill>;
}

/** "Add stay" / "Add restaurant": the super admin's form for a new free listing. */
export function AddListingButton({ kind }: { kind: ListingKind }) {
  const superAdmin = useIsSuperAdmin();
  const [open, setOpen] = useState(false);
  if (!superAdmin) return null;
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}><Plus size={16} aria-hidden="true" /> Add {NOUN[kind]}</Button>
      {open ? <ListingDialog kind={kind} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

const text = (s: string | null | undefined) => s ?? "";

function ListingDialog({ kind, id, initial, onClose }: { kind: ListingKind; id?: string; initial?: ListingFields; onClose: () => void }) {
  const save = useMutation(api.listingAdmin.save);
  const upload = useConvexAction(api.media.upload);
  const addPhoto = useMutation(api.listingAdmin.addPhoto);
  // Set once saved: when a photo then fails, trying again edits this listing instead of adding a second one.
  const [savedId, setSavedId] = useState(id);
  const [newPhotos, setNewPhotos] = useState<NewPhoto[]>([]);
  const { error, pending, run } = useAction();
  const [f, setF] = useState({
    name: text(initial?.name), description: text(initial?.description), stayType: initial?.stayType ?? "resort",
    cuisine: text(initial?.cuisine), address: text(initial?.address), openingHours: text(initial?.openingHours),
    lat: initial?.location ? String(initial.location.lat) : "", lng: initial?.location ? String(initial.location.lng) : "",
    phone: text(initial?.phone), facebookUrl: text(initial?.facebookUrl), instagramUrl: text(initial?.instagramUrl),
    websiteUrl: text(initial?.websiteUrl), businessEmail: text(initial?.businessEmail),
  });
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value });
  const pin = f.lat.trim() && f.lng.trim() ? { lat: Number(f.lat), lng: Number(f.lng) } : null;
  const halfPin = Boolean(f.lat.trim()) !== Boolean(f.lng.trim());

  const submit = () => void run(async () => {
    const shared = {
      name: f.name, description: f.description, phone: f.phone, facebookUrl: f.facebookUrl, instagramUrl: f.instagramUrl,
      websiteUrl: f.websiteUrl, businessEmail: f.businessEmail,
    };
    const details = kind === "resort"
      ? { ...shared, stayType: f.stayType, location: pin }
      : { ...shared, cuisine: f.cuisine, address: f.address, openingHours: f.openingHours };
    const listingId = await save({ kind, ...(savedId ? { id: savedId } : {}), details });
    setSavedId(listingId);
    for (const photo of newPhotos) {
      const photoId = await upload({ purpose: "listing_photo", ...await preparePhoto(photo.file) });
      await addPhoto({ kind, id: listingId, photoId });
      URL.revokeObjectURL(photo.url);
      setNewPhotos((left) => left.filter((p) => p !== photo));
    }
  }).then((ok) => { if (ok) onClose(); });

  return (
    <AdminDialog title={id ? `Edit ${initial?.name ?? NOUN[kind]}` : `Add a ${NOUN[kind]}`} pending={pending} onClose={onClose}>
      <form className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {!id ? <p className="text-sm text-muted">It starts as a free listing: tourists see its contacts below and reach the place directly. Link or invite its owner later.</p> : null}
        <label className="grid gap-1 text-sm font-semibold">Name
          <Input required maxLength={80} value={f.name} onChange={set("name")} />
        </label>
        {kind === "resort" ? (
          <label className="grid gap-1 text-sm font-semibold">Type
            <Select value={f.stayType} onValueChange={(v) => setF({ ...f, stayType: v as typeof f.stayType })}>
              <SelectTrigger aria-label="Type"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="resort">Resort</SelectItem>
                <SelectItem value="hotel">Hotel</SelectItem>
                <SelectItem value="transient">Transient house</SelectItem>
              </SelectContent>
            </Select>
          </label>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid min-w-0 gap-1 text-sm font-semibold">Cuisine
              <Input maxLength={60} placeholder="Filipino" value={f.cuisine} onChange={set("cuisine")} />
            </label>
            <label className="grid min-w-0 gap-1 text-sm font-semibold">Opening hours
              <Input maxLength={120} placeholder="7 AM to 9 PM" value={f.openingHours} onChange={set("openingHours")} />
            </label>
            <label className="grid min-w-0 gap-1 text-sm font-semibold sm:col-span-2">Address
              <Input required maxLength={160} value={f.address} onChange={set("address")} />
            </label>
          </div>
        )}
        <label className="grid gap-1 text-sm font-semibold">Description
          <Textarea rows={3} maxLength={600} value={f.description} onChange={set("description")} />
        </label>
        <ListingPhotos kind={kind} id={savedId} photos={newPhotos} onChange={setNewPhotos} disabled={pending} />
        {kind === "resort" ? (
          <fieldset className="grid min-w-0 gap-2">
            <legend className="text-sm font-semibold">Map pin <span className="font-normal text-muted">(optional)</span></legend>
            <div className="grid grid-cols-2 gap-3">
              <Input aria-label="Latitude" inputMode="decimal" placeholder="Latitude, e.g. 16.3880" value={f.lat} onChange={set("lat")} className="min-w-0" />
              <Input aria-label="Longitude" inputMode="decimal" placeholder="Longitude, e.g. 119.8920" value={f.lng} onChange={set("lng")} className="min-w-0" />
            </div>
            {halfPin ? <p className="text-xs text-danger">Enter both numbers, or clear both.</p> : null}
          </fieldset>
        ) : null}
        <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold">Contacts shown to tourists <span className="font-normal text-muted">(any you have)</span></legend>
          <label className="grid min-w-0 gap-1 text-sm">Phone
            <Input inputMode="tel" placeholder="0917 123 4567" value={f.phone} onChange={set("phone")} />
          </label>
          <label className="grid min-w-0 gap-1 text-sm">Facebook page
            <Input type="url" placeholder="https://facebook.com/…" value={f.facebookUrl} onChange={set("facebookUrl")} />
          </label>
          <label className="grid min-w-0 gap-1 text-sm">Instagram
            <Input type="url" placeholder="https://instagram.com/…" value={f.instagramUrl} onChange={set("instagramUrl")} />
          </label>
          <label className="grid min-w-0 gap-1 text-sm">Website
            <Input type="url" placeholder="https://…" value={f.websiteUrl} onChange={set("websiteUrl")} />
          </label>
          <label className="grid min-w-0 gap-1 text-sm sm:col-span-2">Email for inquiries <span className="text-xs text-muted">(private: Kadao forwards tourists&apos; inquiries here)</span>
            <Input type="email" placeholder="hello@example.com" value={f.businessEmail} onChange={set("businessEmail")} />
          </label>
        </fieldset>
        {error ? <Alert>{error}</Alert> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={pending || !f.name.trim() || halfPin || (pin !== null && (Number.isNaN(pin.lat) || Number.isNaN(pin.lng)))}>
            {pending ? "Saving…" : id ? "Save changes" : `Add ${NOUN[kind]}`}
          </Button>
        </div>
      </form>
    </AdminDialog>
  );
}

/** One extra action in a listing's menu: a link, or something the page opens. */
export type ListingMenuItem = { label: string; href?: string; onSelect?: () => void };

/** One listing in an admin list: name and badges, one line of details, a few labelled facts, actions on the right. */
export function ListingCard({ title, badges, meta, facts, footer, actions }: {
  title: string;
  badges?: ReactNode;
  meta?: ReactNode;
  facts: { label: string; value: ReactNode }[];
  footer?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <li className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:px-8">
      <div className="min-w-0 space-y-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="min-w-0 break-words font-bold text-ink">{title}</h3>
            {badges}
          </div>
          {meta ? <p className="break-words text-xs text-muted">{meta}</p> : null}
        </div>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
          {facts.map((f) => (
            <div key={f.label} className="min-w-0">
              <dt className="text-xs font-semibold tracking-wide text-muted uppercase">{f.label}</dt>
              <dd className="mt-0.5 min-w-0 break-words text-ink">{f.value}</dd>
            </div>
          ))}
        </dl>
        {footer}
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div>
    </li>
  );
}

/** Who owns the listing, for the Owner fact. */
export function OwnerFact({ owner }: { owner: ListingOwner }) {
  return owner
    ? <><span className="block font-semibold">{owner.name}</span><span className="block text-xs text-muted">{owner.username}</span></>
    : <span className="text-muted">None yet</span>;
}

/**
 * A listing's staff actions: the owner (link, change, invite, remove) as a button, and a menu with the page's own
 * items, then Edit and Delete for the super admin.
 */
export function ListingActions({ kind, id, name, owner, fields, items = [] }: {
  kind: ListingKind; id: string; name: string; owner: ListingOwner; fields: ListingFields; items?: ListingMenuItem[];
}) {
  const superAdmin = useIsSuperAdmin();
  const remove = useMutation(api.listingAdmin.remove);
  const confirm = useConfirm();
  const { error, pending, run } = useAction();
  const [dialog, setDialog] = useState<"edit" | "owner" | null>(null);

  const deleteListing = async () => {
    const ok = await confirm({ title: `Delete ${name}?`, body: "It disappears from Kadao. Its visits and inquiries stay in the reports as a removed listing.", confirmLabel: "Delete", danger: true });
    if (ok) await run(() => remove({ kind, id }));
  };
  const hasMenu = items.length > 0 || superAdmin;

  return (
    <>
      <Button type="button" size="sm" variant={owner ? "outline" : "soft"} onClick={() => setDialog("owner")}>{owner ? "Owner" : "Add owner"}</Button>
      {hasMenu ? (
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={`More actions for ${name}`} className="grid size-9 place-items-center rounded-input border border-line text-muted hover:bg-slate-50">
            <MoreHorizontal size={18} aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {items.map((item) => item.href
              ? <DropdownMenuItem key={item.label} asChild><Link href={item.href}>{item.label}</Link></DropdownMenuItem>
              : <DropdownMenuItem key={item.label} onSelect={item.onSelect}>{item.label}</DropdownMenuItem>)}
            {superAdmin ? <DropdownMenuItem onSelect={() => setDialog("edit")}>Edit details and photos</DropdownMenuItem> : null}
            {superAdmin && !owner ? <><DropdownMenuSeparator /><DropdownMenuItem variant="destructive" disabled={pending} onSelect={() => void deleteListing()}>Delete listing</DropdownMenuItem></> : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {error ? <p role="alert" className="w-full text-xs text-danger sm:text-right">{error}</p> : null}
      {dialog === "edit" ? <ListingDialog kind={kind} id={id} initial={fields} onClose={() => setDialog(null)} /> : null}
      {dialog === "owner" ? <OwnerDialog kind={kind} id={id} name={name} owner={owner} superAdmin={superAdmin} onClose={() => setDialog(null)} /> : null}
    </>
  );
}

function OwnerDialog({ kind, id, name, owner, superAdmin, onClose }: { kind: ListingKind; id: string; name: string; owner: ListingOwner; superAdmin: boolean; onClose: () => void }) {
  const assign = useMutation(api.listingAdmin.assignOwner);
  const removeOwner = useMutation(api.listingAdmin.removeOwner);
  const confirm = useConfirm();
  const { error, pending, run } = useAction();
  const [account, setAccount] = useState("");

  const link = () => void run(() => assign({ kind, id, account })).then((ok) => { if (ok) onClose(); });
  const unlink = async () => {
    const ok = await confirm({
      title: `Take ${owner?.name ?? "the owner"} off ${name}?`,
      body: "It becomes a free listing again. Their payout account and papers are removed, and they lose the owner role if this was their only listing. Its rooms, menu and photos stay.",
      confirmLabel: "Remove owner", danger: true,
    });
    if (ok && await run(() => removeOwner({ kind, id }))) onClose();
  };

  return (
    <AdminDialog title={`Owner of ${name}`} pending={pending} onClose={onClose}>
      <div className="grid min-w-0 gap-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <OwnerPill owner={owner} />
          {owner ? <span><b>{owner.name}</b> <span className="text-muted">({owner.username})</span></span> : <span className="text-muted">No owner account yet. Tourists reach the place through its own contacts.</span>}
        </div>
        <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); link(); }}>
          <label className="grid gap-1 text-sm font-semibold">{owner ? "Give it to another account" : "Link the owner's Kadao account"}
            <span className="flex min-w-0 flex-wrap gap-2">
              <Input className="min-w-0 flex-1 basis-56" placeholder="Their email or username" value={account} onChange={(e) => setAccount(e.target.value)} />
              <Button type="submit" disabled={pending || !account.trim()}>{owner ? "Change owner" : "Link owner"}</Button>
            </span>
          </label>
          <p className="text-xs text-muted">The account gets the {kind} owner role. {owner ? "The current owner is taken off first, which waits until their bookings, orders and payouts are finished." : ""}</p>
        </form>
        {superAdmin && !owner ? (
          <p className="text-sm">No Kadao account yet?{" "}
            <NavigationLink className="font-semibold text-primary underline" href={`/admin/users?inviteRole=${kind}&claim=${encodeURIComponent(id)}`}>Invite them by email</NavigationLink>
            : the listing becomes theirs when they accept.
          </p>
        ) : null}
        {superAdmin && owner ? (
          <div className="grid gap-2 border-t border-line pt-4">
            <p className="text-sm text-muted">Make it a free listing again, for example when the owner leaves Kadao or the wrong account was linked.</p>
            <div><Button type="button" variant="outline" className="text-danger" disabled={pending} onClick={() => void unlink()}>Remove owner</Button></div>
          </div>
        ) : null}
        {error ? <Alert>{error}</Alert> : null}
      </div>
    </AdminDialog>
  );
}
