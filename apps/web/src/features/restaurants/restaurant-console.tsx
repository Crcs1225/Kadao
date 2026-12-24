"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useAction as useConvexAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { useRef, useState } from "react";

import { Alert, PageHeader, Pill, Section } from "@/components/ui/console-ui";
import { fareCentavos } from "@/features/admin/money-input";
import { useAction } from "@/features/admin/use-action";
import { UserFacingError } from "@/lib/errors";
import { pesoExact } from "@/lib/format";

import { MapPinForm } from "@/features/maps/map-pin-form";

import { HoursSection } from "./restaurant-hours";
import { RestaurantEvents, RestaurantOrders } from "./restaurant-orders";
import { PageLoading } from "@/components/ui/loading";
import { RestaurantPayouts } from "./restaurant-payouts";
import { RestaurantPermitSection } from "./restaurant-permit";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";

type Mine = NonNullable<FunctionReturnType<typeof api.restaurants.mine>>;
type Item = Mine["menu"][number];
type ProfileForm = { name: string; description: string; cuisine: string; address: string; openingHours: string; phone: string };

const STATUS = {
  pending: { tone: "warning", label: "Waiting for approval", body: "Tourists cannot see your restaurant yet. The Kadao admin checks new listings before they go live." },
  approved: { tone: "success", label: "Listed", body: "Tourists can see your restaurant and menu on Kadao." },
  suspended: { tone: "danger", label: "Hidden", body: "Your restaurant is hidden from tourists. Contact the Kadao admin." },
} as const;

/** Upload one image to Convex storage and return its id. */
async function upload(store: (args: { purpose: "restaurant_photo"; bytes: ArrayBuffer; mime: string }) => Promise<Id<"_storage">>, file: File): Promise<Id<"_storage">> {
  if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) throw new UserFacingError("Choose a photo (JPG or PNG) under 5 MB.");
  return await store({ purpose: "restaurant_photo", bytes: await file.arrayBuffer(), mime: file.type });
}

export type RestaurantSection = "orders" | "events" | "menu" | "riders" | "settings" | "payouts";

const HEADERS: Record<RestaurantSection, { title: string; summary: string }> = {
  orders: { title: "Orders", summary: "Answer pre-orders and move each one through the kitchen." },
  events: { title: "Events", summary: "Event-space inquiries: accept with your terms or decline with a reason." },
  menu: { title: "Menu", summary: "Dishes, prices, photos and what is available today." },
  riders: { title: "Delivery riders", summary: "Your own riders: customers see the name, photo, vehicle and plate during delivery." },
  settings: { title: "Settings", summary: "Your profile, photo and the services you offer." },
  payouts: { title: "Payouts", summary: "What you earned, refunds taken from your payouts, what is waiting and what Kadao sent to your account." },
};

/** P2-12 / P2-13: one page of the restaurant owner's dashboard (the overview is restaurant-overview.tsx). */
export function RestaurantConsole({ section }: { section: RestaurantSection }) {
  const mine = useQuery(api.restaurants.mine, {});
  if (mine === undefined) return <PageLoading />;
  if (mine === null) {
    return (
      <div className="space-y-6">
        <PageHeader title="Your restaurant" summary="Create your listing to start taking pre-orders on Kadao." />
        <CreateListing />
      </div>
    );
  }
  const live = mine.restaurant.status === "approved";
  return (
    <div className="space-y-6">
      <PageHeader {...HEADERS[section]} />
      {!live && (section === "orders" || section === "events") ? <StatusBanner mine={mine} /> : null}
      {section === "orders" && live ? <RestaurantOrders /> : null}
      {section === "events" && live ? (mine.restaurant.acceptsEvents ? <RestaurantEvents /> : <Section title="Event inquiries"><p className="text-sm text-muted">Event inquiries are off. Turn them on in <Link href="/restaurant/settings" className="font-semibold text-primary underline">Settings</Link>.</p></Section>) : null}
      {section === "menu" ? <MenuSection menu={mine.menu} /> : null}
      {section === "riders" ? <RidersSection mine={mine} /> : null}
      {section === "payouts" ? <RestaurantPayouts /> : null}
      {section === "settings" ? (
        <>
          <StatusBanner mine={mine} />
          <ProfileSection mine={mine} />
          <LocationSection mine={mine} />
          <RestaurantPermitSection />
          <HoursSection hours={mine.restaurant.hours} />
          <ServicesSection mine={mine} />
        </>
      ) : null}
    </div>
  );
}

function StatusBanner({ mine }: { mine: Mine }) {
  const r = mine.restaurant;
  const status = STATUS[r.status];
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-white p-4">
      <Pill tone={status.tone}>{status.label}</Pill>
      <p className="min-w-0 flex-1 basis-52 text-sm text-muted">{status.body}</p>
      {r.status === "approved" ? <Link href={`/restaurants/${r._id}`} className="text-sm font-semibold text-primary underline">View public page</Link> : null}
    </div>
  );
}

function ProfileFields({ form, set, hoursSet = false }: { form: ProfileForm; set: (f: ProfileForm) => void; hoursSet?: boolean }) {
  const input = (key: keyof ProfileForm, label: string, placeholder?: string) => {
    // Once weekly hours are set, the text follows them (edited under Opening hours).
    const locked = key === "openingHours" && hoursSet;
    return (
      <label className="block text-sm font-semibold text-ink">
        {label}
        <Input className="mt-1" value={form[key]} placeholder={placeholder} readOnly={locked} aria-describedby={locked ? "hours-locked" : undefined} onChange={(e) => set({ ...form, [key]: e.target.value })} />
        {locked ? <span id="hours-locked" className="mt-1 block text-xs font-normal text-muted">Change these under Opening hours.</span> : null}
      </label>
    );
  };
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {input("name", "Restaurant name")}
      {input("cuisine", "Cuisine", "e.g. Filipino seafood")}
      {input("address", "Address")}
      {input("openingHours", "Opening hours", "e.g. 10:00 AM - 9:00 PM daily")}
      {input("phone", "Phone (shown to tourists)", "Optional")}
      <label className="block text-sm font-semibold text-ink sm:col-span-2">
        Description
        <Textarea className="mt-1 h-24 py-2" value={form.description} maxLength={600} onChange={(e) => set({ ...form, description: e.target.value })} />
      </label>
    </div>
  );
}

const emptyProfile: ProfileForm = { name: "", description: "", cuisine: "", address: "", openingHours: "", phone: "" };
const toArgs = (f: ProfileForm) => ({ ...f, phone: f.phone.trim() || null });

function CreateListing() {
  const invited = useQuery(api.me.invitedBusiness, {});
  // Wait for the invite's business name, so the form starts with it (G-05).
  return invited === undefined ? null : <CreateListingForm invited={invited} />;
}

function CreateListingForm({ invited }: { invited: string | null }) {
  const create = useMutation(api.restaurants.create);
  const { error, pending, run } = useAction();
  const [form, setForm] = useState({ ...emptyProfile, name: invited ?? "" });
  return (
    <Section title="Create your restaurant">
      <p className="mb-4 text-sm text-muted">Fill in your restaurant. It stays hidden until the Kadao admin approves it; meanwhile you can add your menu.</p>
      {error ? <Alert>{error}</Alert> : null}
      <ProfileFields form={form} set={setForm} />
      <Button type="button" className="mt-4" disabled={pending} onClick={() => void run(() => create(toArgs(form)))}>
        {pending ? "Saving…" : "Create listing"}
      </Button>
    </Section>
  );
}

function ProfileSection({ mine }: { mine: Mine }) {
  const r = mine.restaurant;
  const update = useMutation(api.restaurants.updateProfile);
  const uploadMedia = useConvexAction(api.media.upload);
  const setPhoto = useMutation(api.restaurants.setPhoto);
  const { error, pending, run } = useAction();
  const [form, setForm] = useState<ProfileForm>({ name: r.name, description: r.description, cuisine: r.cuisine, address: r.address, openingHours: r.openingHours, phone: r.phone ?? "" });
  const fileInput = useRef<HTMLInputElement>(null);

  return (
    <Section title="Profile">
      {error ? <Alert>{error}</Alert> : null}
      <div className="mb-4 flex flex-wrap items-center gap-4">
        {r.photoUrl ? (
          // Convex storage URL (signed), so a plain <img>.
          // eslint-disable-next-line @next/next/no-img-element
          <img loading="lazy" decoding="async" src={r.photoUrl} alt={r.name} className="size-24 rounded-2xl object-cover" />
        ) : <span className="grid size-24 place-items-center rounded-2xl bg-cream text-xs text-muted">No photo</span>}
        <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void run(async () => setPhoto({ photoId: await upload(uploadMedia, file) }));
        }} />
        <Button type="button" variant="outline" className="inline-flex items-center gap-2" disabled={pending} onClick={() => fileInput.current?.click()}>
          <ImagePlus size={16} aria-hidden /> {r.photoUrl ? "Change photo" : "Add photo"}
        </Button>
        {r.photoUrl ? <Button type="button" variant="outline" disabled={pending} onClick={() => void run(() => setPhoto({ photoId: null }))}>Remove photo</Button> : null}
      </div>
      <ProfileFields form={form} hoursSet={!!r.hours} set={setForm} />
      <div className="mt-4 flex items-center gap-3">
        <Button type="button" disabled={pending} onClick={() => void run(async () => { await update(toArgs(form)); toast.success("Restaurant details saved"); })}>
          {pending ? "Saving…" : "Save profile"}
        </Button>
      </div>
    </Section>
  );
}

function LocationSection({ mine }: { mine: Mine }) {
  const setLocation = useMutation(api.restaurants.setLocation);
  return (
    <Section title="Map pin">
      <MapPinForm location={mine.restaurant.location} save={(location) => setLocation({ location })} pinLabel={mine.restaurant.name}
        help="Put the pin on your entrance. Tourists then see you on the map in the Kadao app and can book a ride to you." />
    </Section>
  );
}

function MenuSection({ menu }: { menu: Item[] }) {
  const categories = useQuery(api.restaurants.categories, {}) ?? [];
  const [editing, setEditing] = useState<Item | "new" | null>(null);
  const grouped = [...new Set(menu.map((i) => i.category))];
  return (
    <Section title="Menu" count={menu.length} action={<Button type="button" className="inline-flex items-center gap-2" onClick={() => setEditing("new")}><Plus size={16} aria-hidden /> Add dish</Button>}>
      {editing ? <ItemForm key={editing === "new" ? "new" : editing._id} item={editing === "new" ? null : editing} categories={categories} onDone={() => setEditing(null)} /> : null}
      {menu.length === 0 ? <p className="text-sm text-muted">No dishes yet. Add your first dish.</p> : null}
      {grouped.map((c) => (
        <div key={c} className="mt-4">
          <h3 className="mb-2 text-sm font-bold uppercase tracking-wider text-muted">{c}</h3>
          <ul className="divide-y divide-line rounded-card border border-line">
            {menu.filter((i) => i.category === c).map((i) => <MenuRow key={i._id} item={i} onEdit={() => setEditing(i)} />)}
          </ul>
        </div>
      ))}
    </Section>
  );
}

function MenuRow({ item, onEdit }: { item: Item; onEdit: () => void }) {
  const save = useMutation(api.restaurants.saveMenuItem);
  const remove = useMutation(api.restaurants.removeMenuItem);
  const uploadMedia = useConvexAction(api.media.upload);
  const setPhoto = useMutation(api.restaurants.setMenuItemPhoto);
  const { error, pending, run } = useAction();
  const [confirm, setConfirm] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const fields = { itemId: item._id, name: item.name, description: item.description, category: item.category, price: item.price, serves: item.serves };

  return (
    <li className="flex flex-wrap items-center gap-3 p-3">
      {item.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img loading="lazy" decoding="async" src={item.photoUrl} alt="" className="size-14 rounded-xl object-cover" />
      ) : <span className="grid size-14 place-items-center rounded-xl bg-cream text-xs text-muted">No photo</span>}
      <div className="min-w-40 flex-1">
        <p className="font-semibold text-ink">{item.name} <span className="font-bold tabular-nums">· {pesoExact(item.price)}</span></p>
        <p className="text-xs text-muted">{[item.description, item.serves && item.serves > 1 ? `good for ${item.serves}` : ""].filter(Boolean).join(" · ")}</p>
        {error ? <p role="alert" className="mt-1 text-xs text-danger">{error}</p> : null}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={item.available} disabled={pending}
          onCheckedChange={(checked) => void run(() => save({ ...fields, available: checked }))} />
        Available
      </label>
      <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) void run(async () => setPhoto({ itemId: item._id, photoId: await upload(uploadMedia, file) }));
      }} />
      <div className="flex gap-1">
        <Button type="button" aria-label={`Photo for ${item.name}`} variant="outline" disabled={pending} onClick={() => fileInput.current?.click()}><ImagePlus size={16} aria-hidden /></Button>
        <Button type="button" aria-label={`Edit ${item.name}`} variant="outline" disabled={pending} onClick={onEdit}><Pencil size={16} aria-hidden /></Button>
        {confirm ? (
          <Button type="button" variant="destructive" disabled={pending} onClick={() => void run(() => remove({ itemId: item._id }))}>Remove</Button>
        ) : (
          <Button type="button" aria-label={`Remove ${item.name}`} variant="outline" disabled={pending} onClick={() => setConfirm(true)}><Trash2 size={16} aria-hidden /></Button>
        )}
      </div>
    </li>
  );
}

function ItemForm({ item, categories, onDone }: { item: Item | null; categories: string[]; onDone: () => void }) {
  const save = useMutation(api.restaurants.saveMenuItem);
  const { error, pending, run } = useAction();
  const [name, setName] = useState(item?.name ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [category, setCategory] = useState(item?.category ?? categories[1] ?? "Mains");
  const [price, setPrice] = useState(item ? String(item.price / 100) : "");
  const [serves, setServes] = useState(item?.serves ? String(item.serves) : "");
  const centavos = fareCentavos(price);

  const submit = async () => {
    const ok = await run(() => save({
      ...(item ? { itemId: item._id } : {}),
      name, description, category, price: centavos ?? 0, serves: serves.trim() ? Number(serves) : null, available: item?.available ?? true,
    }));
    if (ok) onDone();
  };

  return (
    <div className="mb-4 space-y-3 rounded-card border border-primary/30 bg-primary-soft/30 p-4">
      <h3 className="font-bold text-ink">{item ? `Edit ${item.name}` : "New dish"}</h3>
      {error ? <Alert>{error}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-semibold">Name<Input className="mt-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></label>
        <label className="block text-sm font-semibold">Category
          <Select value={category} onValueChange={(v) => setCategory(v)}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>
            {categories.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent></Select>
        </label>
        <label className="block text-sm font-semibold">Price (₱)<Input inputMode="decimal" className="mt-1" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        <label className="block text-sm font-semibold">Good for (people, optional)<Input inputMode="numeric" className="mt-1" value={serves} onChange={(e) => setServes(e.target.value)} /></label>
        <label className="block text-sm font-semibold sm:col-span-2">Description (optional)<Input className="mt-1" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} /></label>
      </div>
      {item ? <p className="text-xs text-muted">A new price applies only to orders placed after you save.</p> : null}
      <div className="flex gap-2">
        <Button type="button" disabled={pending || !name.trim() || centavos === null} onClick={() => void submit()}>{pending ? "Saving…" : "Save dish"}</Button>
        <Button type="button" variant="outline" disabled={pending} onClick={onDone}>Cancel</Button>
      </div>
    </div>
  );
}

/** What the restaurant offers: pre-orders (dine-in, pickup, delivery) and event-space inquiries. */
function ServicesSection({ mine }: { mine: Mine }) {
  const r = mine.restaurant;
  const save = useMutation(api.restaurants.updateServices);
  const { error, pending, run } = useAction();
  const [preorders, setPreorders] = useState(r.acceptsPreorders);
  const [ways, setWays] = useState(r.fulfillment);
  const [fee, setFee] = useState(r.deliveryFee ? String(r.deliveryFee / 100) : "");
  const [area, setArea] = useState(r.deliveryArea);
  const [events, setEvents] = useState(r.acceptsEvents);
  const [capacity, setCapacity] = useState(r.eventCapacity ? String(r.eventCapacity) : "");
  const [details, setDetails] = useState(r.eventDetails);
  const box = (checked: boolean, onChange: (v: boolean) => void, label: string, hint?: string) => (
    <label className="flex items-start gap-3 text-sm text-ink">
      <Checkbox className="mt-0.5 shrink-0" checked={checked} onCheckedChange={(checked) => { onChange(checked === true) }} />
      <span><span className="font-semibold">{label}</span>{hint ? <span className="block text-xs text-muted">{hint}</span> : null}</span>
    </label>
  );
  const feeCentavos = fee.trim() === "" ? 0 : fareCentavos(fee);
  return (
    <Section title="Services">
      {error ? <Alert>{error}</Alert> : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <fieldset className="space-y-3">
          <legend className="mb-2 font-bold text-ink">Meal pre-orders</legend>
          {box(preorders, setPreorders, "Take pre-orders", "Customers pay the whole order online; the money is released to you once served.")}
          {preorders ? (
            <div className="ml-8 space-y-3">
              {box(ways.dineIn, (v) => setWays({ ...ways, dineIn: v }), "Dine-in", "The table is ready and the food is served on arrival.")}
              {box(ways.pickup, (v) => setWays({ ...ways, pickup: v }), "Pickup", "The customer collects the order at the time they chose.")}
              {box(ways.delivery, (v) => setWays({ ...ways, delivery: v }), "Delivery", "You deliver with your own rider and set your own fee.")}
              {ways.delivery ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm font-semibold text-ink">Delivery fee (₱)<Input className="mt-1" inputMode="decimal" value={fee} placeholder="0" onChange={(e) => { setFee(e.target.value) }} /></label>
                  <label className="block text-sm font-semibold text-ink sm:col-span-2">Where you deliver<Input className="mt-1" value={area} maxLength={200} placeholder="e.g. Patar and the Poblacion" onChange={(e) => { setArea(e.target.value) }} /></label>
                </div>
              ) : null}
            </div>
          ) : null}
        </fieldset>
        <fieldset className="space-y-3">
          <legend className="mb-2 font-bold text-ink">Event place</legend>
          {box(events, setEvents, "Take event inquiries", "Groups ask for a date; you answer with your package and deposit terms. Once they accept, they pay your deposit on Kadao.")}
          {events ? (
            <div className="ml-8 grid gap-3">
              <label className="block text-sm font-semibold text-ink"><span className="block">Most guests</span><Input className="mt-1 max-w-32" inputMode="numeric" value={capacity} onChange={(e) => { setCapacity(e.target.value) }} /></label>
              <label className="block text-sm font-semibold text-ink">About the space<Textarea className="mt-1 h-24 py-2" value={details} maxLength={600} placeholder="Air-conditioned hall, sound system…" onChange={(e) => { setDetails(e.target.value) }} /></label>
            </div>
          ) : null}
        </fieldset>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="button" disabled={pending || feeCentavos === null} onClick={() => void run(async () => {
          await save({ acceptsPreorders: preorders, fulfillment: ways, deliveryFee: feeCentavos ?? 0, deliveryArea: area, acceptsEvents: events, eventCapacity: Number(capacity) || 0, eventDetails: details });
          toast.success("Services saved");
        })}>{pending ? "Saving…" : "Save services"}</Button>
        {feeCentavos === null ? <span className="text-sm text-danger">Enter the delivery fee in pesos, e.g. 50.</span> : null}
      </div>
    </Section>
  );
}

type Rider = Mine["riders"][number];
const emptyRider = { name: "", phone: "", plate: "", vehicle: "", active: true };

/** The restaurant's own riders. Delivery is offered only with at least one active rider. */
function RidersSection({ mine }: { mine: Mine }) {
  const [editing, setEditing] = useState<Rider | "new" | null>(null);
  const active = mine.riders.filter((r) => r.active).length;
  return (
    <Section title="Delivery riders" count={mine.riders.length} action={<Button type="button" className="inline-flex items-center gap-2" onClick={() => setEditing("new")}><Plus size={16} aria-hidden /> Add rider</Button>}>
      <p className="mb-3 text-sm text-muted">Delivery uses your own riders. When an order goes out, you pick the rider and send them a link: their phone shares its location with the customer until you mark the order delivered. Customers see the rider&apos;s name, photo, vehicle and plate.{active === 0 ? " Add an active rider before turning on delivery." : ""}</p>
      {editing ? <RiderForm rider={editing === "new" ? null : editing} onDone={() => setEditing(null)} /> : null}
      {mine.riders.length === 0 ? <p className="text-sm text-muted">No riders yet.</p> : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-3">
          {mine.riders.map((r) => (
            <li key={r._id} className="flex items-center gap-3 rounded-card border border-line bg-white p-3">
              <RiderAvatar url={r.photoUrl} name={r.name} />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-ink">{r.name} {r.active ? null : <Pill tone="neutral">Inactive</Pill>}</p>
                <p className="text-xs text-muted">{r.vehicle} · {r.plate} · {r.phone}</p>
              </div>
              <Button type="button" aria-label={`Edit ${r.name}`} variant="outline" onClick={() => setEditing(r)}><Pencil size={16} aria-hidden /></Button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function RiderAvatar({ url, name }: { url: string | null; name: string }) {
  return url ? (
    // Convex storage URL (signed), so a plain <img>.
    // eslint-disable-next-line @next/next/no-img-element
    <img loading="lazy" decoding="async" src={url} alt={name} className="size-12 shrink-0 rounded-full object-cover" />
  ) : <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-bold text-primary" aria-hidden>{name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>;
}

function RiderForm({ rider, onDone }: { rider: Rider | null; onDone: () => void }) {
  const save = useMutation(api.restaurants.saveRider);
  const uploadMedia = useConvexAction(api.media.upload);
  const setPhoto = useMutation(api.restaurants.setRiderPhoto);
  const { error, pending, run } = useAction();
  const [form, setForm] = useState(rider ? { name: rider.name, phone: rider.phone, plate: rider.plate, vehicle: rider.vehicle, active: rider.active } : emptyRider);
  const [file, setFile] = useState<File | null>(null);
  const text = (key: "name" | "phone" | "plate" | "vehicle", label: string, placeholder: string) => (
    <label className="block text-sm font-semibold text-ink">{label}<Input className="mt-1" value={form[key]} placeholder={placeholder} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>
  );
  return (
    <div className="mb-4 space-y-3 rounded-card border border-line bg-cream p-4">
      {error ? <Alert>{error}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {text("name", "Full name", "Juan Dela Cruz")}
        {text("phone", "Mobile number", "0917 123 4567")}
        {text("plate", "Plate number", "AB 1234")}
        {text("vehicle", "Vehicle", "Red Honda motorcycle")}
        <label className="block text-sm font-semibold text-ink">Photo (shown to customers)
          <input type="file" accept="image/*" className="mt-1 block w-full text-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <label className="flex items-center gap-3 text-sm font-semibold text-ink"><Switch checked={form.active} onCheckedChange={(checked) => setForm({ ...form, active: checked })} /> Active (can be assigned)</label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending} onClick={() => void run(async () => {
          const riderId = await save({ ...(rider ? { riderId: rider._id } : {}), ...form });
          if (file) await setPhoto({ riderId, photoId: await upload(uploadMedia, file) });
          onDone();
        })}>{pending ? "Saving…" : "Save rider"}</Button>
        <Button type="button" variant="outline" disabled={pending} onClick={onDone}>Cancel</Button>
      </div>
    </div>
  );
}

