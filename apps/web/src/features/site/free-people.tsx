"use client";

import { api } from "@kadao/backend/api";
import { CONTACT_CHANNELS, CONTACT_LABEL } from "@kadao/core";
import { useQuery } from "convex/react";
import { BadgeCheck, Globe, Phone } from "lucide-react";

import { FacebookLogo, InstagramLogo } from "@/components/ui/social-icons";

import { ListingInquiryForm } from "./listing-inquiry-form";
import { Band, TENANT } from "./site-parts";

const ICON = { facebook: FacebookLogo, instagram: InstagramLogo, website: Globe, phone: Phone } as const;
const VEHICLE = { tricycle: "Tricycle", boat: "Boat", car: "Car", van: "Van" } as const;
const card = "flex flex-col gap-4 rounded-[2rem] border border-line bg-white p-7 shadow-soft";

function Face({ name, photoUrl }: { name: string; photoUrl: string | null }) {
  return photoUrl
    // Signed Convex storage URL, so a plain <img>.
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={photoUrl} alt="" className="size-16 shrink-0 rounded-2xl object-cover" />
    : <span aria-hidden className="grid size-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-primary to-accent text-2xl font-extrabold text-white">{name.slice(0, 1)}</span>;
}

/** Guides listed without a Kadao account: tourists reach them through their own contacts. */
export function FreeGuides() {
  const guides = useQuery(api.freePeople.listed, { tenantSlug: TENANT })?.guides;
  if (!guides?.length) return null;
  return (
    <Band title="More local guides" intro="Contact them directly to agree on the day, the plan and the price.">
      <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {guides.map((g) => (
          <li key={g.id} className={card}>
            <div className="flex items-center gap-3">
              <Face name={g.name} photoUrl={g.photoUrl} />
              <div className="min-w-0">
                <h3 className="break-words text-lg font-bold text-ink">{g.name}</h3>
                {g.certified ? <p className="inline-flex items-center gap-1 text-xs font-bold text-success"><BadgeCheck size={12} aria-hidden /> LGU-certified</p> : null}
              </div>
            </div>
            {g.description ? <p className="whitespace-pre-line text-sm text-muted">{g.description}</p> : null}
            {g.specialties.length ? <div className="flex flex-wrap gap-2">{g.specialties.map((s) => <span key={s} className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">{s}</span>)}</div> : null}
            <div className="mt-auto flex flex-wrap gap-2">
              {CONTACT_CHANNELS.flatMap((channel) => {
                const value = g.contacts[channel];
                if (!value) return [];
                const Icon = ICON[channel];
                return [(
                  <a key={channel} href={channel === "phone" ? `tel:${value}` : value} {...(channel === "phone" ? {} : { target: "_blank", rel: "noopener noreferrer nofollow" })}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-4 text-sm font-semibold text-ink hover:border-primary hover:text-primary">
                    <Icon size={20} aria-hidden />{channel === "phone" ? `${CONTACT_LABEL.phone} ${value}` : CONTACT_LABEL[channel]}
                  </a>
                )];
              })}
            </div>
          </li>
        ))}
      </ul>
    </Band>
  );
}

/** Drivers listed without a Kadao account: tourists ask for a ride and Kadao's staff call the driver. */
export function FreeDrivers() {
  const drivers = useQuery(api.freePeople.listed, { tenantSlug: TENANT })?.drivers;
  if (!drivers?.length) return null;
  return (
    <Band id="drivers" title="Local drivers" intro="Tell us when and where. Kadao asks the driver, then calls or texts you with the answer and the price.">
      <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {drivers.map((d) => (
          <li key={d.id} className={card}>
            <div className="flex items-center gap-3">
              <Face name={d.name} photoUrl={d.photoUrl} />
              <div className="min-w-0">
                <h3 className="break-words text-lg font-bold text-ink">{d.name}</h3>
                <p className="text-sm text-muted">{VEHICLE[d.vehicle]}{d.seats ? ` · ${d.seats} ${d.seats === 1 ? "seat" : "seats"}` : ""}</p>
              </div>
            </div>
            {d.description ? <p className="whitespace-pre-line text-sm text-muted">{d.description}</p> : null}
            <ListingInquiryForm kind="driver" listingId={d.id} name={d.name} className="mt-auto" />
          </li>
        ))}
      </ul>
    </Band>
  );
}
