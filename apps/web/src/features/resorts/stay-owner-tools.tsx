"use client";

/* eslint-disable @next/next/no-img-element -- Convex storage links and local file previews, which next/image cannot optimize (same as the menu photos). */
import { toast } from "sonner";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { dialogActions } from "@/components/ui/dialog-styles";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useAction as useConvexAction, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";

import { Plus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Alert, Section } from "@/components/ui/console-ui";
import { errorText } from "@/lib/errors";
import { manilaToday, pesoExact } from "@/lib/format";
import { parsePesos } from "@/lib/money-input";

import { stayTypes } from "./stay-directory";
import { selectedPhotos } from "./stay-photos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Modal, type ModalHandle } from "@/components/ui/modal";
import { DataTable, dataColumns, ownerTable, ownerTableHead } from "@/components/ui/data-table";
import { cn } from "@/lib/cn";

type Dashboard = FunctionReturnType<typeof api.resorts.dashboard>;
type Room = Dashboard["rooms"][number];
const promoCol = dataColumns<Dashboard["resort"]["promos"][number]>();

function OwnerForm({ children, label, save, reset = false, onSuccess, onCancel }: {
  children: ReactNode; label: string; reset?: boolean; onSuccess?: () => void; onCancel?: () => void;
  save: (data: FormData, form: HTMLFormElement) => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true); setError("");
    try {
      await save(new FormData(form), form);
      if (reset) form.reset();
      toast.success("Saved");
      onSuccess?.();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="space-y-3" onSubmit={(event) => void submit(event)}>
      <fieldset disabled={busy} className="min-w-0 space-y-3">{children}</fieldset>
      <div className={dialogActions}>{onCancel && <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>}<Button type="submit" disabled={busy}>{busy ? "Saving..." : label}</Button></div>
      {error && <Alert>{error}</Alert>}
    </form>
  );
}

const value = (data: FormData, name: string) => String(data.get(name) ?? "");

/** `listing`: name, type, description and gallery. `rooms`: room offers and promotions. */
export function StayOwnerTools({ resort, rooms, part }: Pick<Dashboard, "resort" | "rooms"> & { part: "listing" | "rooms" }) {
  const saveListing = useMutation(api.resorts.saveListing);
  const addGalleryPhotos = useConvexAction(api.resorts.addGalleryPhotos);
  const setProfilePhoto = useMutation(api.resorts.setProfilePhoto);
  const [pendingPhotos, setPendingPhotos] = useState<File[]>([]);
  const [profileError, setProfileError] = useState("");
  const [profilePending, setProfilePending] = useState(false);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  // Object URLs are created and revoked as an effect because they are browser resources.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { const urls = pendingPhotos.map((file) => URL.createObjectURL(file)); setPreviewUrls(urls); return () => urls.forEach((url) => URL.revokeObjectURL(url)); }, [pendingPhotos]);
  const addPromo = useMutation(api.resorts.addPromo);
  const removePromo = useMutation(api.resorts.removePromo);
  const [promotionFormKey, setPromotionFormKey] = useState(0);
  const [discountType, setDiscountType] = useState<"percent" | "fixed">("percent");
  const [removeError, setRemoveError] = useState("");
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const roomDialog = useRef<ModalHandle>(null);
  const listingDialog = useRef<ModalHandle>(null);
  const galleryDialog = useRef<ModalHandle>(null);
  const promotionDialog = useRef<ModalHandle>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const promoColumns = useMemo(() => promoCol.columns([
    promoCol.accessor("name", { header: "Promotion", meta: { className: "font-bold text-ink" } }),
    promoCol.accessor((promo) => promo.flatAmount ?? promo.percent, {
      id: "discount", header: "Discount", enableSorting: false,
      cell: ({ row: { original: promo } }) => <Badge className="bg-primary-soft text-primary">{promo.flatAmount !== undefined ? pesoExact(promo.flatAmount) : `${promo.percent}%`} off</Badge>,
    }),
    promoCol.accessor((promo) => promo.roomId ? rooms.find((room) => room._id === promo.roomId)?.name ?? "Room unavailable" : "All room types", { id: "room", header: "Room type", meta: { className: "text-muted" } }),
    promoCol.accessor("from", { header: "Dates", meta: { className: "whitespace-nowrap text-muted" }, cell: ({ row: { original: promo } }) => `${promo.from} to ${promo.through}` }),
    promoCol.display({
      id: "actions", header: () => <span className="sr-only">Actions</span>,
      cell: ({ row: { original: promo } }) => (
        <Button type="button" aria-label={`Remove ${promo.name}`} variant="outline" disabled={deleting !== null} onClick={() => {
          setDeleting(promo.id); setRemoveError("");
          void removePromo({ id: promo.id }).catch((failure) => setRemoveError(errorText(failure))).finally(() => setDeleting(null));
        }}>{deleting === promo.id ? "Removing..." : "Remove"}</Button>
      ),
    }),
  ]), [rooms, deleting, removePromo]);
  useEffect(() => {
    if (part === "rooms" && window.location.hash === "#add-room") roomDialog.current?.showModal();
    if (part === "listing" && window.location.hash === "#property-photos") galleryDialog.current?.showModal();
  }, [part]);

  return (
    <div className="grid items-start gap-5 md:grid-cols-2">
      {part === "listing" ? <>
        <Section variant="admin" title="Property profile" action={<Button type="button" variant="outline" onClick={() => listingDialog.current?.showModal()}>Edit profile</Button>}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2"><h2 className="text-xl font-bold text-ink">{resort.name}</h2><Badge className="bg-primary-soft text-primary">{stayTypes[resort.stayType as keyof typeof stayTypes] ?? resort.stayType}</Badge></div>
            <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold uppercase tracking-wider text-muted">About the property</p><p className="mt-2 whitespace-pre-wrap text-sm text-ink">{resort.description || "Add a description to introduce your property to guests."}</p></div>
          </div>
          <Modal title="" ref={listingDialog} labelledBy="listing-dialog-title" className="max-w-xl">
            <div className="mb-6 flex items-center justify-between"><h2 id="listing-dialog-title" className="text-xl font-bold">Edit property profile</h2><Button type="button" aria-label="Close" variant="ghost" size="icon" onClick={() => listingDialog.current?.close()}><X size={20} aria-hidden /></Button></div>
            <OwnerForm label="Save listing" onSuccess={() => listingDialog.current?.close()} onCancel={() => listingDialog.current?.close()} save={(data) => saveListing({ stayType: value(data, "type") as keyof typeof stayTypes, name: value(data, "name"), description: value(data, "description") })}>
              <label className="block text-sm font-bold">Name<Input name="name" defaultValue={resort.name} className="mt-1" maxLength={120} required /></label>
              <label className="block text-sm font-bold">Property type<Select name="type" defaultValue={resort.stayType}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(stayTypes).map(([type, title]) => <SelectItem key={type} value={type}>{title}</SelectItem>)}</SelectContent></Select></label>
              <label className="block text-sm font-bold">Description<Textarea name="description" defaultValue={resort.description} className="mt-1 min-h-28 py-2" maxLength={2000} /></label>
            </OwnerForm>
          </Modal>
        </Section>
        <Section variant="admin" title="Property photos" action={<Button type="button" variant="outline" onClick={() => galleryDialog.current?.showModal()}>Manage photos</Button>}>
          <Badge className="bg-[#BDB2FF]/25 text-[#554398]">{resort.photoCount} {resort.photoCount === 1 ? "photo" : "photos"}</Badge>
          <p className="mt-4 text-sm text-muted">Add property photos and choose a profile image guests will see.</p>
          {resort.gallery?.length > 0 && <div className="mt-4 flex gap-2 overflow-x-auto">{resort.gallery.slice(0, 4).map((photo) => <img loading="lazy" decoding="async" key={photo.id} src={photo.url} alt="Property" className="size-20 shrink-0 rounded-xl object-cover" />)}</div>}
          <Modal title="" ref={galleryDialog} labelledBy="gallery-dialog-title" onClose={() => { setPendingPhotos([]); setProfileError(""); }} className="max-w-2xl">
            <div className="mb-6 flex items-center justify-between"><h2 id="gallery-dialog-title" className="text-xl font-bold">Manage property photos</h2><Button type="button" aria-label="Close" variant="ghost" size="icon" onClick={() => galleryDialog.current?.close()}><X size={20} aria-hidden /></Button></div>
            <p className="text-sm text-muted">Select a saved photo as your business profile image. The first gallery photo is your cover.</p>
            {profileError && <Alert>{profileError}</Alert>}
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {(resort.gallery ?? []).map((photo) => <div key={photo.id} className="overflow-hidden rounded-2xl border border-line bg-slate-50">
                <img loading="lazy" decoding="async" src={photo.url} alt="Property gallery" className="aspect-square w-full object-cover" />
                <div className="p-2">{resort.profilePhotoId === photo.id ? <Badge className="bg-success-soft text-success">Profile photo</Badge> : <Button type="button" disabled={profilePending} variant="link" className="min-h-10 px-0 text-xs font-bold" onClick={() => { setProfileError(""); setProfilePending(true); void setProfilePhoto({ photoId: photo.id }).catch((failure) => setProfileError(errorText(failure))).finally(() => setProfilePending(false)); }}>Use as profile photo</Button>}</div>
              </div>)}
            </div>
            <div className="mt-6 border-t border-line pt-5">
              <OwnerForm label="Add photos" reset onSuccess={() => setPendingPhotos([])} save={async (_data, form) => { const photos = await selectedPhotos((form.elements.namedItem("photos") as HTMLInputElement).files, 4); if (photos.length) await addGalleryPhotos({ photos }); }}>
                <p className="text-sm text-muted">Add up to four JPEG, PNG or WebP photos at a time, 900 KB each. Your gallery can hold 20 photos.</p>
                <label className="block text-sm font-bold">Choose photos<input name="photos" className="mt-2 block w-full text-sm font-normal" type="file" accept="image/jpeg,image/png,image/webp" multiple required onChange={(event) => setPendingPhotos(Array.from(event.target.files ?? []))} /></label>
                {previewUrls.length > 0 && <div className="grid grid-cols-3 gap-2">{previewUrls.map((url, index) => <img loading="lazy" decoding="async" key={url} src={url} alt={`Selected photo ${index + 1}`} className="aspect-square w-full rounded-xl object-cover" />)}</div>}
              </OwnerForm>
            </div>
          </Modal>
        </Section>
      </> : null}
      {part === "rooms" ? <Section variant="admin" title="Room offers & inventory" action={<Button id="add-room" type="button" onClick={() => { setEditingRoom(null); roomDialog.current?.showModal(); }}><Plus size={16} className="inline" aria-hidden /> Add room type</Button>}>
        <ul className="divide-y divide-line">
          {rooms.map((room) => <li key={room._id} className="flex flex-wrap items-start justify-between gap-4 py-5">
            <div className="min-w-0 flex-1 space-y-2.5">
              <p className="font-bold text-ink">{room.name}</p>
              <div className="flex flex-wrap gap-2">
                <Badge className="bg-primary-soft text-primary">{room.capacity} {room.capacity === 1 ? "guest" : "guests"} per room</Badge>
                <Badge className="bg-[#BDB2FF]/25 text-[#554398]">{room.units} {room.units === 1 ? "room" : "rooms"}</Badge>
                <Badge className="bg-[#FFD6E0]/60 text-[#9b3658]">{pesoExact(room.nightlyRate)} / night</Badge>
              </div>
            </div>
            <Button type="button" variant="outline" aria-label={`Edit ${room.name}`} onClick={() => { setEditingRoom(room); roomDialog.current?.showModal(); }}>Edit</Button>
          </li>)}
        </ul>
        {!rooms.length && <p className="text-sm text-muted">Add your first room type.</p>}
        <Modal title="" ref={roomDialog} onClose={() => setEditingRoom(null)} labelledBy="room-dialog-title" className="max-w-2xl">
          <div className="mb-6 flex items-center justify-between gap-4">
            <h2 id="room-dialog-title" className="text-xl font-bold">{editingRoom ? "Edit room type" : "Add room type"}</h2>
            <Button type="button" aria-label="Close" variant="ghost" size="icon" onClick={() => roomDialog.current?.close()}><X size={20} aria-hidden /></Button>
          </div>
          <RoomEditor key={editingRoom?._id ?? "new"} room={editingRoom ?? undefined} onDone={() => roomDialog.current?.close()} />
        </Modal>
      </Section> : null}
      {part === "rooms" ? <Section variant="admin" title="Stay promotions" action={<Button type="button" onClick={() => { setDiscountType("percent"); setPromotionFormKey((key) => key + 1); promotionDialog.current?.showModal(); }}><Plus size={16} className="inline" aria-hidden /> New promotion</Button>}>
        <p className="mb-4 text-sm text-muted">Guests can choose one eligible promotion per stay and use each promotion once per account. All nights must fall within the promotion dates.</p>
        {removeError && <Alert>{removeError}</Alert>}
        {resort.promos.length ? <DataTable label="Stay promotions" data={resort.promos} columns={promoColumns} getRowId={(promo) => promo.id} empty="No promotions yet."
          className={cn(ownerTable, "min-w-[620px]")} headClassName={ownerTableHead} bodyClassName="divide-y divide-line" /> : <p className="rounded-2xl bg-slate-50 p-5 text-sm text-muted">No promotions yet.</p>}
        <Modal title="" ref={promotionDialog} labelledBy="promotion-dialog-title" className="max-w-xl">
          <div className="mb-6 flex items-center justify-between gap-4"><h2 id="promotion-dialog-title" className="text-xl font-bold">New promotion</h2><Button type="button" aria-label="Close" variant="ghost" size="icon" onClick={() => promotionDialog.current?.close()}><X size={20} aria-hidden /></Button></div>
        <OwnerForm key={promotionFormKey} label="Add promotion" reset onSuccess={() => promotionDialog.current?.close()} onCancel={() => promotionDialog.current?.close()} save={(data) => addPromo({
          name: value(data, "name"),
          percent: discountType === "percent" ? Number(data.get("discount")) : 0,
          ...(discountType === "fixed" ? { flatAmount: parsePesos(value(data, "discount")) ?? -1 } : {}),
          ...(value(data, "roomId") && value(data, "roomId") !== "all" ? { roomId: value(data, "roomId") as Id<"rooms"> } : {}),
          from: value(data, "from"), through: value(data, "through"),
        })}>
          <label className="block text-sm font-bold">Promotion name<Input name="name" maxLength={100} required /></label>
          <label className="block text-sm font-bold">Discount type<Select value={discountType} onValueChange={(v) => setDiscountType(v as "percent" | "fixed")}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="percent">Percentage</SelectItem><SelectItem value="fixed">Fixed amount per stay</SelectItem></SelectContent></Select></label>
          <label className="block text-sm font-bold">{discountType === "percent" ? "Percent off" : "Amount off (PHP)"}<Input name="discount" type="number" min={discountType === "percent" ? "1" : "0.01"} max={discountType === "percent" ? "100" : "500000"} step={discountType === "percent" ? "1" : "0.01"} required /></label>
          <label className="block text-sm font-bold">Applies to<Select name="roomId" defaultValue="all"><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All room types</SelectItem>{rooms.map((room) => <SelectItem key={room._id} value={room._id}>{room.name}</SelectItem>)}</SelectContent></Select></label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-sm font-bold">First night<DatePicker name="from" min={manilaToday()} required /></label>
            <label className="block text-sm font-bold">Last night<DatePicker name="through" min={manilaToday()} required /></label>
          </div>
        </OwnerForm>
        </Modal>
      </Section> : null}
    </div>
  );
}

function RoomEditor({ room, onDone }: { room?: Room; onDone: () => void }) {
  const saveRoom = useMutation(api.resorts.saveRoom);
  const replacePhotos = useConvexAction(api.resorts.replaceRoomPhotos);
  const [savedId, setSavedId] = useState(room?._id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const photos = await selectedPhotos((form.elements.namedItem("photos") as HTMLInputElement).files, 4);
      const roomId = await saveRoom({
        roomId: savedId, name: value(data, "name"), description: value(data, "description"),
        nightlyRate: parsePesos(value(data, "rate")) ?? -1, capacity: Number(data.get("capacity")), units: Number(data.get("units")),
      });
      setSavedId(roomId);
      if (photos.length) await replacePhotos({ roomId, photos });
      onDone();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4">
      <fieldset disabled={busy} className="space-y-4">
        <label className="block text-sm font-bold">Room name<Input name="name" className="mt-1" defaultValue={room?.name} maxLength={100} required /></label>
        <label className="block text-sm font-bold">Description<Textarea name="description" className="mt-1 min-h-24 py-2" defaultValue={room?.description} maxLength={1000} /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-bold">Nightly rate (PHP)<Input name="rate" className="mt-1" type="number" min="0" max="500000" step="0.01" defaultValue={room ? room.nightlyRate / 100 : ""} required /></label>
          <label className="block text-sm font-bold">Guests per room<Input name="capacity" className="mt-1" type="number" min="1" max="50" defaultValue={room?.capacity ?? 1} required /></label>
        </div>
        <label className="block text-sm font-bold">Number of rooms<Input name="units" className="mt-1" type="number" min="1" max="50" defaultValue={room?.units ?? 1} required /></label>
        {room?.photos?.length ? <div className="flex flex-wrap gap-2">{room.photos.map((photo) => <img loading="lazy" decoding="async" key={photo} src={photo} alt={room.name} className="size-20 rounded-xl object-cover" />)}</div> : null}
        <label className="block text-sm font-bold">Room photos<input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple className="mt-2 block w-full text-sm font-normal" /></label>
        <p className="text-xs text-muted">Choose up to four JPEG, PNG or WebP photos under 900 KB each. New photos replace existing photos.</p>
      </fieldset>
      {error && <Alert>{error}</Alert>}
      <div className={dialogActions}><Button type="button" variant="outline" disabled={busy} onClick={onDone}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? "Saving..." : room ? "Save changes" : "Add room"}</Button></div>
    </form>
  );
}
