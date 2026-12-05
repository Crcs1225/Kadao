"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useQueries } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Image from "next/image";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useState } from "react";

import { Pill } from "@/components/ui/console-ui";
import { card } from "@/features/tourist/tourist-ui";
import { manilaToday, pesoExact } from "@/lib/format";

import { StayBookingForm } from "./stay-booking-form";
import { stayDemoMedia } from "./stay-demo-media";
import { StayGuestReviews } from "./stay-guest-reviews";
import { stayTypes } from "./stay-directory";
import { StayPromotionVoucher } from "./stay-promotion-voucher";
import { TIER_PILL } from "./tier-pill";
import { PageLoading } from "@/components/ui/loading";

export function StayDetail() {
  const { resortId } = useParams<{ resortId: string }>();
  // The same page serves the public site (/resorts/<id>) and the tourist dashboard (/dashboard/stays/<id>).
  const allStays = usePathname().startsWith("/dashboard") ? "/dashboard/stays" : "/resorts";
  const { stay: result } = useQueries({
    stay: { query: api.resorts.get, args: { resortId, onDate: manilaToday() } },
  }) as { stay: FunctionReturnType<typeof api.resorts.get> | Error | undefined };
  const [roomId, setRoom] = useState<Id<"rooms">>();
  // Older deployments validate the ID before the handler runs.
  if (result instanceof Error && !(result.message.includes("ArgumentValidationError") && result.message.includes("resortId"))) {
    throw result;
  }
  const stay = result instanceof Error ? null : result;
  const selected = stay?.rooms.find((room) => room._id === roomId) ?? stay?.rooms[0];
  if (stay === undefined) return <PageLoading label="Loading stay…" />;
  if (!stay) return <p className="p-8">Listing unavailable. <Link className="underline" href={allStays}>Browse stays</Link></p>;

  const demo = stayDemoMedia(stay.demoMedia);
  const [uploadedCover, ...uploadedGallery] = stay.photos;
  const cover = uploadedCover ?? demo?.cover;
  const gallery = uploadedCover ? uploadedGallery : demo?.gallery ?? [];
  const initials = stay.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
      <Link href={allStays} className="mb-4 inline-block text-sm font-bold text-ink underline">All stays</Link>
      <div className="mb-6 overflow-hidden rounded-[2rem] border border-line bg-white shadow-soft">
        {cover && <div className="relative h-44 bg-primary-soft sm:h-72 lg:h-80">
          <Image src={cover} alt={uploadedCover ? `${stay.name} cover photo` : demo?.coverAlt ?? `${stay.name} cover photo`}
            fill unoptimized={Boolean(uploadedCover)} className="object-cover" sizes="(max-width: 1280px) 100vw, 1216px" />
        </div>}
        <div className="relative space-y-3 p-4 sm:p-6">
          <div className={`relative grid size-20 place-items-center overflow-hidden rounded-2xl border-4 border-white bg-primary-soft text-2xl font-extrabold text-primary shadow-sm ${cover ? "-mt-12" : ""}`}>
            {stay.profilePhoto ? <Image src={stay.profilePhoto} alt="" fill unoptimized className="object-cover" sizes="80px" /> : demo?.icon ? <Image src={demo.icon} alt="" fill className="object-cover" sizes="80px" /> : <span aria-hidden="true">{initials}</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Pill>{stayTypes[stay.stayType]}</Pill><Pill tone={TIER_PILL[stay.tier].tone}>{TIER_PILL[stay.tier].label}</Pill>
            {demo && <Pill tone="warning">Demo listing</Pill>}
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">{stay.name}</h1>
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
        <div className="min-w-0 space-y-5 sm:space-y-6">
          <section className={`${card} min-w-0 p-4 sm:p-6`}>
            <h2 className="mb-3 text-xl font-extrabold">Rooms &amp; offers</h2>
            {stay.rooms.length === 0 ? <p className="text-sm text-muted">Room offers haven&rsquo;t been posted yet.</p> : (
              <ul className="space-y-3">{stay.rooms.map((room) => {
                const roomPhoto = room.photos?.[0] ?? demo?.rooms.get(room.name);
                return <li key={room._id}>
                  <button type="button" aria-pressed={selected?._id === room._id} onClick={() => setRoom(room._id)}
                    className="grid w-full gap-4 rounded-2xl border border-line bg-white p-4 text-left aria-pressed:border-primary aria-pressed:bg-primary-soft sm:grid-cols-[auto_minmax(0,1fr)]">
                    {roomPhoto && <span className="relative block aspect-[4/3] w-full overflow-hidden rounded-xl bg-cream sm:w-36">
                      <img src={roomPhoto} alt={`Photo of ${room.name}`} className="h-full w-full object-cover" />
                      {!room.photos?.length && <span className="absolute bottom-2 left-2 rounded-full bg-white px-2 py-1 text-xs font-semibold text-ink">Sample photo</span>}
                    </span>}
                    <span className={roomPhoto ? undefined : "sm:col-span-2"}>
                      <span className="block font-bold">{room.name}</span>
                      <span className="block text-sm text-muted">Up to {room.capacity} guests · {room.units} {room.units === 1 ? "room" : "rooms"} of this type</span>
                      {room.description && <span className="mt-1 block text-sm">{room.description}</span>}
                      <span className="mt-2 block font-bold">{pesoExact(room.nightlyRate)} / night</span>
                    </span>
                  </button>
                </li>;
              })}</ul>
            )}
            {!!stay.promos.length && <div className="mt-5 border-t border-line pt-4">
              <h3 className="font-bold">Promotions</h3>
              <ul className="mt-3 space-y-3">
                {stay.promos.map(({ id, ...promo }) => <li key={id}><StayPromotionVoucher {...promo} /></li>)}
              </ul>
            </div>}
          </section>
          <StayGuestReviews resortId={stay._id} />
        </div>
        {stay.canBookOnline && selected ? <StayBookingForm key={selected._id} resortId={stay._id} room={selected} /> :
          <p className={card}>This property is currently unavailable for online booking.</p>}
      </div>
    </div>
  );
}
