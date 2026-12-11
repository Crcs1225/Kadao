"use client";

import { api } from "@kadao/backend/api";
import { useAction as useConvexAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Camera, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { Card } from "@/components/ui/card";
import { AccountSettings } from "@/features/auth/account-settings";
import { errorText } from "@/lib/errors";

import { DeleteAccount, DownloadMyData } from "./delete-account";
import { ErrorNote, PageTitle } from "./tourist-ui";
import { Loading } from "@/components/ui/loading";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type Details = NonNullable<FunctionReturnType<typeof api.me.details>>;

/** The tourist's account: photo, personal details, emergency contact and sign-in settings. */
export function TouristAccount() {
  const details = useQuery(api.me.details, {});
  return (
    <div className="min-w-0">
      <PageTitle title="Your account">Keep your details up to date. Drivers, riders and places use your name and mobile for your bookings; your emergency contact is who Kadao calls if you send an SOS.</PageTitle>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {details === undefined ? <Loading label="Loading your details…" /> : details === null ? <p>Profile unavailable.</p> : <DetailsForm d={details} />}
        <div className="space-y-5">
          <PrivacyNote />
          <div id="settings" className="scroll-mt-20"><AccountSettings /></div>
          <DownloadMyData />
          <DeleteAccount />
        </div>
      </div>
    </div>
  );
}

function completeness(d: Details) {
  const checks = [!!d.photoUrl, !!d.phone, !!d.emergencyContact, !!d.birthday, !!d.address];
  return Math.round((100 * (1 + checks.filter(Boolean).length)) / (1 + checks.length));
}

const FIELD_ERROR: Record<string, string> = {
  name: "Enter your full name (2 to 80 characters).",
  phone: "Enter a Philippine mobile number, e.g. 0917 123 4567.",
  birthday: "Enter a valid birthday (you must be at least 13).",
  address: "Enter at least your town or city and province.",
  emergencyContact: "Enter the contact's name and a Philippine mobile number.",
};

function DetailsForm({ d }: { d: Details }) {
  const save = useMutation(api.me.updateDetails);
  const [form, setForm] = useState({
    name: d.name, phone: d.phone ?? "", birthday: d.birthday ?? "",
    street: d.address?.street ?? "", city: d.address?.city ?? "", province: d.address?.province ?? "",
    contactName: d.emergencyContact?.name ?? "", relationship: d.emergencyContact?.relationship ?? "", contactPhone: d.emergencyContact?.phone ?? "",
  });
  const [errors, setErrors] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => { setForm({ ...form, [k]: e.target.value }); setMessage(null); };
  const field = (k: keyof typeof form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block text-sm font-semibold text-ink">{label}<Input className={`min-h-11 rounded-2xl px-4 mt-1.5`} value={form[k]} onChange={set(k)} {...props} /></label>
  );
  const pct = completeness(d);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrors([]);
    setMessage(null);
    try {
      await save({
        name: form.name, phone: form.phone, birthday: form.birthday || null,
        address: { street: form.street, city: form.city, province: form.province },
        emergencyContact: { name: form.contactName, relationship: form.relationship, phone: form.contactPhone },
      });
      setMessage("Saved.");
    } catch (err) {
      const data = (err as { data?: { code?: string; fields?: string[] } }).data;
      if (data?.code === "invalid_details" && data.fields) setErrors(data.fields);
      else setMessage(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card as="section" aria-labelledby="profile-title" className="space-y-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-4">
        <PhotoPicker photoUrl={d.photoUrl} name={d.name} />
        <div className="min-w-0 flex-1">
          <h2 id="profile-title" className="text-xl font-extrabold text-ink">{d.name}</h2>
          <p className="text-sm break-all text-muted">{d.username.includes("@") ? <>Email: {d.username} <span className="text-xs">(your sign-in; change it in Settings)</span></> : <>Sign-in: {d.username}</>}</p>
          <div className="mt-2 h-2 w-full max-w-xs overflow-hidden rounded-full bg-cream" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Profile complete">
            <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted">Profile {pct}% complete</p>
        </div>
      </div>

      <form onSubmit={(e) => void submit(e)} className="space-y-6" noValidate>
        {errors.length ? <ErrorNote>{errors.map((f) => FIELD_ERROR[f] ?? f).join(" ")}</ErrorNote> : null}
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 font-bold text-ink">About you</legend>
          {field("name", "Full name", { autoComplete: "name", maxLength: 80 })}
          {field("phone", "Mobile number", { autoComplete: "tel", inputMode: "tel", placeholder: "0917 123 4567" })}
          {field("birthday", "Birthday (optional)", { type: "date", autoComplete: "bday" })}
        </fieldset>
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-1 font-bold text-ink">Emergency contact <span className="font-normal text-muted">(recommended)</span></legend>
          <p className="-mt-1 text-xs text-muted sm:col-span-2">Someone Kadao can call if you press SOS or something happens on a trip.</p>
          {field("contactName", "Name", { maxLength: 80 })}
          {field("relationship", "Relationship", { maxLength: 40, placeholder: "e.g. sister, friend" })}
          {field("contactPhone", "Mobile number", { inputMode: "tel", placeholder: "0918 765 4321" })}
        </fieldset>
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-1 font-bold text-ink">Home address <span className="font-normal text-muted">(optional)</span></legend>
          <p className="-mt-1 text-xs text-muted sm:col-span-2">Town and province are enough. Deliveries ask for the address on each order.</p>
          <div className="sm:col-span-2">{field("street", "Street, barangay (optional)", { autoComplete: "street-address", maxLength: 160 })}</div>
          {field("city", "Town or city", { autoComplete: "address-level2", maxLength: 80 })}
          {field("province", "Province", { autoComplete: "address-level1", maxLength: 80 })}
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" disabled={saving}>{saving ? "Saving…" : "Save details"}</Button>
          {message ? <span role="status" className={message === "Saved." ? "text-sm text-success" : "text-sm text-danger"}>{message}</span> : null}
        </div>
      </form>
    </Card>
  );
}

function PhotoPicker({ photoUrl, name }: { photoUrl: string | null; name: string }) {
  const uploadMedia = useConvexAction(api.media.upload);
  const setPhoto = useMutation(api.me.setPhoto);
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function upload(file: File) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) return setError("Choose a JPG, PNG or WebP photo under 5 MB.");
    setBusy(true);
    setError(null);
    try {
      const photoId = await uploadMedia({ purpose: "profile_photo", bytes: await file.arrayBuffer(), mime: file.type });
      await setPhoto({ photoId });
    } catch (e) {
      setError(e instanceof Error && e.message === "upload" ? "The photo could not be uploaded. Try again." : errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col items-center gap-1">
      <button type="button" onClick={() => fileInput.current?.click()} disabled={busy} aria-label={photoUrl ? "Change your photo" : "Add a photo"}
        className="group relative size-20 overflow-hidden rounded-full border-2 border-white bg-primary-soft shadow-soft">
        {photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img loading="lazy" decoding="async" src={photoUrl} alt={name} className="size-full object-cover" />
        ) : <UserRound size={36} className="mx-auto text-primary" aria-hidden />}
        <span className="absolute inset-x-0 bottom-0 grid h-7 place-items-center bg-ink/60 text-white"><Camera size={14} aria-hidden /></span>
      </button>
      <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
      {photoUrl ? <button type="button" className="text-xs text-muted underline" disabled={busy} onClick={() => void setPhoto({ photoId: null })}>Remove</button> : null}
      {error ? <p role="alert" className="max-w-40 text-center text-xs text-danger">{error}</p> : null}
    </div>
  );
}

function PrivacyNote() {
  return (
    <Card as="section" aria-labelledby="privacy-title" className="space-y-2 border-primary/10 bg-primary-soft p-5">
      <h2 id="privacy-title" className="flex items-center gap-2 font-bold text-ink"><ShieldCheck size={18} className="text-primary" aria-hidden /> How we use your details</h2>
      <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
        <li>Your name and mobile go to the driver, rider or place of each booking.</li>
        <li>Your emergency contact is used only for SOS and safety incidents.</li>
        <li>Birthday and address are optional and are never shown to businesses.</li>
        <li>Kadao admins can see these details to help you; you can change or remove them any time.</li>
      </ul>
      <p className="text-sm"><Link href="/privacy" className="font-semibold text-primary underline">Privacy policy</Link> · <Link href="/terms" className="font-semibold text-primary underline">Terms</Link></p>
    </Card>
  );
}
