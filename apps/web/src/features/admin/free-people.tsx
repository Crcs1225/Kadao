"use client";

import { api } from "@kadao/backend/api";
import { dayText } from "@kadao/core";
import { useAction as useConvexAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ImagePlus, Plus } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Alert, Pill } from "@/components/ui/console-ui";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { manilaToday } from "@/lib/format";

import { AdminDialog } from "./admin-dialog";
import { ListingCard, useIsSuperAdmin } from "./listing-admin";
import { shrinkPhoto } from "./listing-photos";
import { useAction } from "./use-action";

type Kind = "guide" | "driver";
type Person = FunctionReturnType<typeof api.freePeople.adminList>[number];
const VEHICLE = { tricycle: "Tricycle", boat: "Boat", car: "Car", van: "Van" } as const;

/**
 * Free listings of people without a Kadao account (decided 2026-12-17), on the Guides and Drivers pages. Guides show
 * their own contacts; a driver's number is for staff, and tourists ask for a ride through Listing inquiries.
 */
export function FreePeoplePanel({ kind }: { kind: Kind }) {
  const rows = useQuery(api.freePeople.adminList, { kind });
  const superAdmin = useIsSuperAdmin();
  const remove = useMutation(api.freePeople.remove);
  const confirm = useConfirm();
  const { error, pending, run } = useAction();
  const [open, setOpen] = useState<Person | "new" | null>(null);

  async function removePerson(p: Person) {
    if (await confirm({ title: `Delete ${p.name}?`, body: "Their listing, photo and contacts are deleted from Kadao. Requests tourists already sent stay in Listing inquiries.", confirmLabel: "Delete", danger: true })) {
      await run(() => remove({ id: p._id }));
    }
  }

  return (
    <Card as="section" aria-labelledby="free-people" className="mt-6 overflow-hidden rounded-[2.5rem]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-5 py-6 sm:px-8">
        <div className="max-w-2xl space-y-1">
          <h2 id="free-people" className="text-lg font-bold">Free listings</h2>
          <p className="text-sm text-muted">{kind === "guide"
            ? "Guides without a Kadao account. Tourists see their contacts and arrange the tour with them."
            : "Drivers without a Kadao account. Tourists ask for a ride, and the request goes to Listing inquiries so your team can call the driver. Tourists never see the driver's number."}</p>
        </div>
        {superAdmin ? <Button type="button" onClick={() => setOpen("new")}><Plus size={16} aria-hidden /> Add free listing</Button> : null}
        {error ? <Alert>{error}</Alert> : null}
      </div>
      {!rows?.length ? <p className="px-5 py-8 text-sm text-muted sm:px-8">{rows === undefined ? "Loading…" : `No free-listed ${kind}s yet.`}</p> : (
        <ul className="divide-y divide-line">
          {rows.map((p) => (
            <ListingCard key={p._id} title={p.name}
              badges={p.visible ? <Pill tone="success">Shown</Pill> : <Pill>Hidden</Pill>}
              meta={p.description || undefined}
              facts={[
                kind === "guide"
                  ? { label: "LGU certificate", value: p.certificate ? `${p.certificate.number} · ${p.certificate.expiresOn < manilaToday() ? "expired" : "until"} ${dayText(p.certificate.expiresOn, true)}` : "None" }
                  : { label: "Vehicle", value: `${VEHICLE[p.vehicle ?? "tricycle"]}${p.seats ? ` · ${p.seats} ${p.seats === 1 ? "seat" : "seats"}` : ""}` },
                { label: "Phone", value: p.contacts.phone ? <a href={`tel:${p.contacts.phone}`} className="font-semibold text-primary">{p.contacts.phone}</a> : "None" },
                { label: "Photo", value: p.photoUrl ? "Added" : "None" },
              ]}
              actions={superAdmin ? (
                <>
                  <Button type="button" size="sm" variant="outline" onClick={() => setOpen(p)} aria-label={`Edit ${p.name}`}>Edit</Button>
                  <Button type="button" size="sm" variant="outline" className="text-danger" disabled={pending} onClick={() => void removePerson(p)} aria-label={`Delete ${p.name}`}>Delete</Button>
                </>
              ) : null} />
          ))}
        </ul>
      )}
      {open ? <PersonDialog kind={kind} person={open === "new" ? null : open} onClose={() => setOpen(null)} /> : null}
    </Card>
  );
}

function PersonDialog({ kind, person, onClose }: { kind: Kind; person: Person | null; onClose: () => void }) {
  const save = useMutation(api.freePeople.save);
  const upload = useConvexAction(api.media.upload);
  const { error, pending, run } = useAction();
  const guide = kind === "guide";
  const [f, setF] = useState({
    name: person?.name ?? "", description: person?.description ?? "", specialties: person?.specialties.join(", ") ?? "",
    certificate: person?.certificate?.number ?? "", expiresOn: person?.certificate?.expiresOn ?? "",
    vehicle: person?.vehicle ?? ("tricycle" as const), seats: person?.seats ? String(person.seats) : "",
    phone: person?.contacts.phone ?? "", facebook: person?.contacts.facebook ?? "", instagram: person?.contacts.instagram ?? "", website: person?.contacts.website ?? "",
  });
  const [visible, setVisible] = useState(person?.visible ?? true);
  const [agreed, setAgreed] = useState(person !== null);
  const [photo, setPhoto] = useState<{ file: File; url: string } | "remove" | null>(null);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value });
  const preview = photo === "remove" ? null : photo?.url ?? person?.photoUrl ?? null;

  async function choose(file: File | undefined) {
    if (!file) return;
    const readable = ["image/jpeg", "image/png", "image/webp"].includes(file.type) && await createImageBitmap(file).then((b) => { b.close(); return true; }, () => false);
    setPhotoNote(readable ? null : "Use a JPG, PNG or WebP photo.");
    if (readable) setPhoto({ file, url: URL.createObjectURL(file) });
  }

  const submit = () => void run(async () => {
    const photoId = photo === "remove" ? null : photo ? await upload({ purpose: "listing_photo", ...await shrinkPhoto(photo.file) }) : undefined;
    await save({
      ...(person ? { id: person._id } : {}), kind, name: f.name, description: f.description, visible, agreed,
      specialties: guide ? f.specialties.split(",") : [],
      certificate: guide && (f.certificate.trim() || f.expiresOn) ? { number: f.certificate, expiresOn: f.expiresOn } : null,
      ...(guide ? {} : { vehicle: f.vehicle, ...(f.seats.trim() ? { seats: Number(f.seats) } : {}) }),
      contacts: guide ? { phone: f.phone, facebook: f.facebook, instagram: f.instagram, website: f.website } : { phone: f.phone },
      ...(photoId !== undefined ? { photoId } : {}),
    });
  }).then((ok) => { if (ok) onClose(); });

  const label = "grid min-w-0 content-start gap-1 text-sm font-semibold";
  const small = "grid min-w-0 gap-1 text-sm";
  const optional = <span className="font-normal text-muted">(optional)</span>;
  return (
    <AdminDialog title={person ? `Edit ${person.name}` : `Add a free-listed ${kind}`} pending={pending} onClose={onClose}>
      <form className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <label className={label}>Full name
          <Input required maxLength={80} value={f.name} onChange={set("name")} />
          {guide ? null : <span className="text-xs font-normal text-muted">Tourists see the first name and last initial, such as “Ricardo D.”</span>}
        </label>
        <label className={label}><span>About {guide ? "the guide" : "the driver"} {optional}</span>
          <Textarea rows={3} maxLength={600} value={f.description} onChange={set("description")} placeholder={guide ? "Languages, places they know, experience." : "Places they drive to, languages, hours."} />
        </label>
        {guide ? (
          <>
            <label className={label}><span>Specialties {optional}</span>
              <Input value={f.specialties} onChange={set("specialties")} placeholder="Caves, snorkelling, photo tours" />
              <span className="text-xs font-normal text-muted">Separate them with commas, up to 8.</span>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}><span>LGU certificate number {optional}</span>
                <Input maxLength={60} value={f.certificate} onChange={set("certificate")} />
              </label>
              <label className={label}>Certificate expires
                <DatePicker value={f.expiresOn} onChange={(day) => setF({ ...f, expiresOn: day })} />
              </label>
              <p className="text-xs text-muted sm:col-span-2">“LGU-certified” shows only while the certificate is valid. Check it with the LGU tourism office first.</p>
            </div>
          </>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>Vehicle
              <Select value={f.vehicle} onValueChange={(v) => setF({ ...f, vehicle: v as keyof typeof VEHICLE })}>
                <SelectTrigger aria-label="Vehicle"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(VEHICLE).map(([id, text]) => <SelectItem key={id} value={id}>{text}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <label className={label}><span>Passenger seats {optional}</span>
              <Input type="number" min={1} max={60} value={f.seats} onChange={set("seats")} />
            </label>
          </div>
        )}
        <div className="grid gap-2">
          <p className="text-sm font-semibold">Photo {optional}</p>
          <div className="flex flex-wrap items-center gap-3">
            {/* Signed Convex storage URL or a local preview, so a plain <img>. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {preview ? <img src={preview} alt="Chosen photo" className="size-20 rounded-2xl object-cover" /> : null}
            <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Photo" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
            <Button type="button" variant="outline" disabled={pending} onClick={() => picker.current?.click()}><ImagePlus size={16} aria-hidden /> {preview ? "Change photo" : "Add photo"}</Button>
            {preview ? <Button type="button" variant="link" className="text-danger" disabled={pending} onClick={() => setPhoto(person?.photoUrl ? "remove" : null)}>Remove</Button> : null}
          </div>
          {photoNote ? <p role="status" className="text-xs text-danger">{photoNote}</p> : null}
        </div>
        {guide ? (
          <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold">Contacts shown to tourists <span className="font-normal text-muted">(at least one)</span></legend>
            <label className={small}>Phone<Input inputMode="tel" placeholder="0917 123 4567" value={f.phone} onChange={set("phone")} /></label>
            <label className={small}>Facebook page<Input type="url" placeholder="https://facebook.com/…" value={f.facebook} onChange={set("facebook")} /></label>
            <label className={small}>Instagram<Input type="url" placeholder="https://instagram.com/…" value={f.instagram} onChange={set("instagram")} /></label>
            <label className={small}>Website<Input type="url" placeholder="https://…" value={f.website} onChange={set("website")} /></label>
          </fieldset>
        ) : (
          <label className={label}>Phone
            <Input required inputMode="tel" placeholder="0917 123 4567" value={f.phone} onChange={set("phone")} />
            <span className="text-xs font-normal text-muted">For your team only. Tourists never see it.</span>
          </label>
        )}
        <label className="flex items-center gap-2 text-sm"><Checkbox checked={visible} onCheckedChange={(v) => setVisible(v === true)} /> Show to tourists</label>
        <label className="flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} />
          <span>{guide ? "The guide agreed that Kadao shows their name, photo and contacts." : "The driver agreed that Kadao shows their short name and photo, and calls them about rides."}</span></label>
        {error ? <Alert>{error}</Alert> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={pending || !f.name.trim() || !agreed}>{pending ? "Saving…" : person ? "Save changes" : `Add ${kind}`}</Button>
        </div>
      </form>
    </AdminDialog>
  );
}
