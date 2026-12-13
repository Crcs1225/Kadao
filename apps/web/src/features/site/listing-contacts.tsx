"use client";

import { CONTACT_CHANNELS, CONTACT_LABEL, type ContactChannel, type LeadListingKind } from "@kadao/core";
import { Camera, Globe, MessageCircle, Phone } from "lucide-react";

import { useTrackLead } from "@/lib/lead-tracking";

const ICON = { facebook: MessageCircle, instagram: Camera, website: Globe, phone: Phone } as const;

/**
 * A free listing's own contact links. Each tap is counted (with where the tourist came from) before
 * the link opens, so Kadao can show the business the guests it sent.
 */
export function ListingContacts({ kind, listingId, name, contacts, className = "" }: {
  kind: LeadListingKind; listingId: string; name: string;
  contacts: Partial<Record<ContactChannel, string>> | null | undefined; className?: string;
}) {
  const track = useTrackLead();
  const channels = CONTACT_CHANNELS.filter((c) => contacts?.[c]);
  if (!contacts || channels.length === 0) return null;
  return (
    <section className={`rounded-2xl border border-line bg-white p-4 ${className}`} aria-labelledby="listing-contacts">
      <h2 id="listing-contacts" className="font-bold text-ink">Contact {name} directly</h2>
      <p className="mt-1 text-sm text-muted">{name} is not taking bookings on Kadao yet. Message or call them to ask about {kind === "resort" ? "rooms, prices and availability" : "tables, the menu and opening hours"}.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {channels.map((channel) => {
          const Icon = ICON[channel];
          const value = contacts[channel]!;
          const href = channel === "phone" ? `tel:${value}` : value;
          return (
            <a key={channel} href={href} {...(channel === "phone" ? {} : { target: "_blank", rel: "noopener noreferrer nofollow" })}
              onClick={() => { void track({ kind, listingId, event: "contact", channel }); }}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-4 text-sm font-semibold text-ink hover:border-primary hover:text-primary">
              <Icon size={16} aria-hidden />{channel === "phone" ? `${CONTACT_LABEL.phone} ${value}` : CONTACT_LABEL[channel]}
            </a>
          );
        })}
      </div>
    </section>
  );
}
