"use client";

import { api } from "@kadao/backend/api";
import { STAY_KIND_LABEL, stayLook } from "@kadao/core";
import type { Id } from "@kadao/backend/dataModel";
import { useQueries } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Maximize2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useMemo, useRef, useState } from "react";

import { Pill } from "@/components/ui/console-ui";
import { card } from "@/features/tourist/tourist-ui";
import { manilaToday, pesoExact } from "@/lib/format";

import { StayBookingForm } from "./stay-booking-form";
import type { StayDates } from "./stay-date-picker";
import { stayDemoMedia } from "./stay-demo-media";
import { StayGuestReviews } from "./stay-guest-reviews";
import { StayPhotoViewer } from "./stay-photo-viewer";
import { StayPlaceholder } from "./stay-placeholder";
import { StayPromotionVoucher } from "./stay-promotion-voucher";
import { TIER_PILL } from "./tier-pill";
import { TrustedBadge } from "@/components/ui/trusted-badge";
import { PageLoading } from "@/components/ui/loading";
import type { ModalHandle } from "@/components/ui/modal";
import { ListingContacts } from "@/features/site/listing-contacts";
import { DetailUnavailable } from "@/components/ui/detail-unavailable";
import { ListingInquiryForm } from "@/features/site/listing-inquiry-form";
import { ShareButton } from "@/features/site/share-button";
import { useListingView } from "@/lib/lead-tracking";

export type StayView = FunctionReturnType<typeof api.resorts.get>;

/** `initial`: the stay as the server read it, shown until the live answer arrives. */
export function StayDetail({ initial }: { initial?: StayView }) {
  const { resortId } = useParams<{ resortId: string }>();
  // The same page serves the public site (/resorts/<id>) and the tourist dashboard (/dashboard/stays/<id>).
  const allStays = usePathname().startsWith("/dashboard") ? "/dashboard/stays" : "/resorts";
  const onDate = manilaToday();
  const queries = useMemo(() => ({
    stay: { query: api.resorts.get, args: { resortId, onDate } },
  }), [resortId, onDate]);
  const { stay: live } = useQueries(queries) as { stay: StayView | Error | undefined };
  const result = live === undefined ? initial ?? undefined : live;
  const [roomId, setRoom] = useState<Id<"rooms">>();
  const [promoId, setPromoId] = useState<string | null>(null);
  const [dates, setDates] = useState<StayDates>({ checkIn: "", checkOut: "" });
  const dialog = useRef<ModalHandle>(null);
  const photoOpener = useRef<HTMLButtonElement>(null);
  const [roomGallery, setRoomGallery] = useState<{ title: string; photos: string[]; index: number } | null>(null);
  useListingView("resort", resortId);
  // Older deployments validate the ID before the handler runs.
  if (result instanceof Error && !(result.message.includes("ArgumentValidationError") && result.message.includes("resortId"))) {
    throw result;
  }
  const stay = result instanceof Error ? null : result;
  const selected = stay?.rooms.find((room) => room._id === roomId) ?? stay?.rooms[0];
  if (stay === undefined) return <PageLoading label="Loading stay…" />;
  if (!stay) return <DetailUnavailable title="This stay is not available" description="Check the link or choose another place." href={allStays} linkLabel="All stays" />;

  const promotion = stay.promos.find((item) => item.id === promoId);
  const checkoutTimestamp = Date.parse(dates.checkOut);
  const lastNight = Number.isFinite(checkoutTimestamp) && dates.checkIn && dates.checkOut > dates.checkIn
    ? new Date(checkoutTimestamp - 86_400_000).toISOString().slice(0, 10) : null;
  const demo = stayDemoMedia(stay.demoMedia);
  const [uploadedCover, ...uploadedGallery] = stay.photos;
  const cover = uploadedCover ?? demo?.cover;
  const gallery = uploadedCover ? uploadedGallery : demo?.gallery ?? [];
  const initials = stay.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
      <Link href={allStays} className="mb-4 inline-block text-sm font-bold text-ink underline">All stays</Link>
      <div className="mb-6 overflow-hidden rounded-[2rem] border border-line bg-white shadow-soft">
        {!cover && <div className="h-44 sm:h-64"><StayPlaceholder stayType={stay.stayType} name={stay.name} iconSize={72} /></div>}
        {cover && <div className="relative h-44 bg-primary-soft sm:h-72 lg:h-80">
          <Image src={cover} alt={uploadedCover ? `${stay.name} cover photo` : demo?.coverAlt ?? `${stay.name} cover photo`}
            fill unoptimized={Boolean(uploadedCover)} className="object-cover" sizes="(max-width: 1280px) 100vw, 1216px" />
        </div>}
        <div className="relative space-y-3 p-4 sm:p-6">
          <div className="relative -mt-12 grid size-20 place-items-center overflow-hidden rounded-2xl border-4 border-white bg-primary-soft text-2xl font-extrabold text-primary shadow-sm">
            {stay.profilePhoto ? <Image src={stay.profilePhoto} alt="" fill unoptimized className="object-cover" sizes="80px" /> : demo?.icon ? <Image src={demo.icon} alt="" fill className="object-cover" sizes="80px" /> : <span aria-hidden="true">{initials}</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Pill>{STAY_KIND_LABEL[stayLook(stay.stayType, stay.name).kind]}</Pill>{stay.tier === "verified" && <Pill tone={TIER_PILL[stay.tier].tone}>{TIER_PILL[stay.tier].label}</Pill>}{stay.kmFromTown != null && <Pill>{stay.kmFromTown === 0 ? "In town" : `About ${stay.kmFromTown} km from town`}</Pill>}{stay.trusted ? <TrustedBadge /> : null}
            {demo && <Pill tone="warning">Demo listing</Pill>}
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">{stay.name}</h1>
          <ShareButton kind="resort" listingId={stay._id} name={stay.name} className="w-fit" />
          <p className="max-w-3xl whitespace-pre-wrap text-muted">{stay.description}</p>
        </div>
      </div>
      {gallery.length > 0 && (
        <section className="mb-6 space-y-3" aria-labelledby="stay-gallery">
          <h2 id="stay-gallery" className="text-xl font-extrabold">Property gallery</h2>
          {demo && !uploadedCover && <p className="text-sm text-muted">Sample photos for testing. They don&rsquo;t show the actual property.</p>}
          <ul className="flex snap-x gap-3 overflow-x-auto pb-2">
            {gallery.map((url, index) => <li key={url} className="relative aspect-video w-[82%] shrink-0 snap-start overflow-hidden rounded-2xl bg-cream sm:w-[55%] xl:w-[40%]">
              <Image src={url} alt={uploadedCover ? `${stay.name}, property photo ${index + 2}` : `Sample resort photo ${index + 1}`}
                fill unoptimized={Boolean(uploadedCover)} className="object-cover" sizes="(max-width: 640px) 82vw, 540px" />
            </li>)}
          </ul>
        </section>
      )}
      <div className="grid items-start gap-5 sm:gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-5 empty:hidden sm:space-y-6">
          {stay.rooms.length || stay.promos.length ? <section className={`${card} min-w-0 p-4 sm:p-6`}>
            <h2 className="mb-3 text-xl font-extrabold">Rooms &amp; offers</h2>
            {stay.rooms.length === 0 ? null : (
              <ul className="space-y-3">{stay.rooms.map((room) => {
                const demoPhoto = demo?.rooms.get(room.name);
                const photos = room.photos?.length ? room.photos : demoPhoto ? [demoPhoto] : [];
                const active = selected?._id === room._id;
                return <li key={room._id} className={`grid gap-4 rounded-2xl border p-4 ${active ? "border-primary bg-primary-soft" : "border-line bg-white"} ${photos.length ? "sm:grid-cols-[auto_minmax(0,1fr)]" : ""}`}>
                    {photos[0] && <button type="button" aria-haspopup="dialog" aria-label={`View photos of ${room.name}`}
                      onClick={(event) => {
                        photoOpener.current = event.currentTarget;
                        setRoomGallery({ title: room.photos?.length ? room.name : `${room.name} · Sample photo`, photos, index: 0 });
                        dialog.current?.showModal();
                      }}
                      className="relative block aspect-[4/3] w-full self-start overflow-hidden rounded-xl bg-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:w-36">
                      <Image src={photos[0]} alt="" fill unoptimized={Boolean(room.photos?.length)} className="object-cover" sizes="(max-width: 639px) 85vw, 144px" />
                      {!room.photos?.length && <span className="absolute bottom-2 left-2 rounded-full bg-white px-2 py-1 text-xs font-semibold text-ink">Sample photo</span>}
                      <span className="absolute right-2 bottom-2 grid size-7 place-items-center rounded-md bg-ink/75 text-white"><Maximize2 size={15} aria-hidden /></span>
                    </button>}
                    <button type="button" aria-pressed={active} onClick={() => {
                      if (active) return;
                      setRoom(room._id);
                      setDates({ checkIn: "", checkOut: "" });
                      if (promotion?.roomId && promotion.roomId !== room._id) setPromoId(null);
                    }}
                      className="min-w-0 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                      <span className="block font-bold">{room.name}</span>
                      <span className="block text-sm text-muted">Up to {room.capacity} guests · {room.units} {room.units === 1 ? "room" : "rooms"} of this type</span>
                      {room.description && <span className="mt-1 block text-sm">{room.description}</span>}
                      <span className="mt-2 block font-bold">{pesoExact(room.nightlyRate)} / night</span>
                    </button>
                </li>;
              })}</ul>
            )}
            {!!stay.promos.length && <div className="mt-5 border-t border-line pt-4">
              <h3 className="font-bold">Promotions</h3>
              {stay.canBookOnline && selected && <p className="mt-1 text-sm text-muted">Select one promotion. Each can be used once per account.</p>}
              <ul className="mt-3 space-y-3">
                {stay.promos.map(({ id, ...promo }) => {
                  const disabledReason = promo.roomId && promo.roomId !== selected?._id ? "Other room type" :
                    lastNight && (dates.checkIn < promo.from || lastNight > promo.through) ? "Unavailable for these dates" : undefined;
                  return <li key={id}><StayPromotionVoucher {...promo} choice={stay.canBookOnline && selected ? {
                    active: id === promoId && !promo.used && !disabledReason,
                    disabledReason,
                    onSelect: () => setPromoId((current) => current === id ? null : id),
                  } : undefined} /></li>;
                })}
              </ul>
            </div>}
          </section> : null}
          <StayGuestReviews key={stay._id} resortId={stay._id} />
        </div>
        {stay.canBookOnline && selected ? <StayBookingForm key={selected._id} resortId={stay._id} room={selected}
          selection={dates} onDatesChange={setDates} promotion={promotion}
          onClearPromotion={(id) => setPromoId((current) => current === id ? null : current)} /> :
          stay.freeListing || (stay.contacts && Object.keys(stay.contacts).length > 0)
            ? <div className="grid h-fit gap-3">
                <ListingContacts kind="resort" listingId={stay._id} name={stay.name} contacts={stay.contacts} />
                {stay.freeListing ? <ListingInquiryForm kind="resort" listingId={stay._id} name={stay.name} /> : null}
              </div>
            : null}
      </div>
      <StayPhotoViewer dialog={dialog} title={roomGallery?.title ?? "Room photo"}
        photo={roomGallery?.photos[roomGallery.index]}
        onClose={() => { setRoomGallery(null); photoOpener.current?.focus(); }}
        gallery={roomGallery ? {
          index: roomGallery.index, count: roomGallery.photos.length,
          onStep: (offset) => setRoomGallery((current) => current && ({
            ...current, index: (current.index + offset + current.photos.length) % current.photos.length,
          })),
        } : undefined} />
    </div>
  );
}
