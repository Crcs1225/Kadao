"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { ArrowLeft, ArrowRight, Clock3, MapPin, PartyPopper, Phone, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { useCart } from "@/features/restaurants/cart";
import { METHOD_LABEL } from "@/features/restaurants/restaurant-directory";
import { RestaurantDirectory, type Restaurant } from "@/features/restaurants/restaurant-directory";
import { cartLines, RestaurantMenu, RestaurantPhoto, type RestaurantDetail } from "@/features/restaurants/restaurant-menu";
import { pesoExact } from "@/lib/format";

import { Band, PageHero, TENANT } from "./site-parts";
import { PageLoading } from "@/components/ui/loading";
import { TrustedBadge } from "@/components/ui/trusted-badge";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { ListingContacts } from "./listing-contacts";
import { ListingInquiryForm } from "./listing-inquiry-form";
import { ShareButton } from "./share-button";
import { useListingView } from "@/lib/lead-tracking";
import { btn } from "@/components/ui/button-styles";
import { cn } from "@/lib/cn";

/** Public restaurant directory (P2-12): search, filter by service and how you get the meal. */
export function RestaurantsPage({ initial }: { initial: Restaurant[] | null }) {
  return (
    <>
      <PageHero eyebrow="Restaurants in Bolinao" title="Pre-order your meal" accent="before you go.">
        Browse local restaurants and their menus with prices. Pre-order for dine-in, pickup or delivery, or ask about an event place for your group.
      </PageHero>
      <Band title="Restaurants on Kadao" intro="Every restaurant here was checked by the Kadao admin. Prices are set by each restaurant.">
        <RestaurantDirectory basePath="/restaurants" initial={initial} />
      </Band>
    </>
  );
}

/** One restaurant: menu with a cart. Checkout continues in the tourist dashboard (sign-in keeps the cart). */
export function RestaurantMenuPage({ initial }: { initial: RestaurantDetail | null }) {
  const { restaurantId } = useParams<{ restaurantId: string }>();
  const live = useQuery(api.restaurants.get, { tenantSlug: TENANT, restaurantId });
  const r = live === undefined ? initial ?? undefined : live;
  const { qty } = useCart();
  useListingView("restaurant", restaurantId);

  if (r === undefined) return <PageLoading />;
  if (r === null) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
        <h1 className="text-2xl font-extrabold text-ink">This restaurant is not available</h1>
        <p className="mt-2 text-muted">It may be under review or no longer listed.</p>
        <Link href="/restaurants" className={cn(btn.primary, "mt-6 px-6 md:min-h-11")}>All restaurants</Link>
      </div>
    );
  }
  const lines = cartLines(r, qty);
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const subtotal = lines.reduce((n, l) => n + l.qty * l.dish.price, 0);
  const orderHref = `/dashboard/restaurants/${r._id}`;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 pb-32 sm:px-6">
      <Link href="/restaurants" className="mb-6 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted hover:text-primary">
        <ArrowLeft size={16} aria-hidden /> All restaurants
      </Link>
      <header className="flex flex-col gap-6 rounded-[2rem] border border-line bg-white p-5 shadow-soft sm:flex-row sm:items-center sm:p-8">
        <RestaurantPhoto url={r.photoUrl} name={r.name} className="h-40 w-full shrink-0 rounded-2xl sm:size-32" />
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{r.name}{r.trusted ? <TrustedBadge className="ml-2" /> : r.verified ? <VerifiedBadge className="ml-2" /> : null}</h1>
          <p className="font-semibold text-primary">{r.cuisine}</p>
          <ShareButton kind="restaurant" listingId={r._id} name={r.name} className="mt-2 w-fit" />
          {r.description ? <p className="mt-2 text-muted">{r.description}</p> : null}
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
            <span className="inline-flex items-center gap-1.5"><MapPin size={14} aria-hidden />{r.address}</span>
            {r.openingHours ? <span className="inline-flex items-center gap-1.5"><Clock3 size={14} aria-hidden />{r.openingHours}</span> : null}
            {r.phone && !r.contacts?.phone ? <a href={`tel:${r.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 text-primary underline"><Phone size={14} aria-hidden />{r.phone}</a> : null}
          </p>
          <p className="mt-3 flex flex-wrap gap-1.5">
            {r.methods.map((m) => <span key={m} className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-bold text-primary">{METHOD_LABEL[m]}{m === "delivery" && r.deliveryFee ? ` · ${pesoExact(r.deliveryFee)} fee` : ""}</span>)}
          </p>
        </div>
      </header>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {r.methods.length > 0 || r.menu.length > 0 ? <p className="rounded-2xl bg-primary-soft p-4 text-sm text-ink">
          {r.methods.length > 0
            ? <>Add dishes to your cart, then sign in to choose {r.methods.map((m) => METHOD_LABEL[m].toLowerCase()).join(", ")} and pay online. Cancel before the kitchen starts for a full refund.</>
            : "Use the menu to plan your visit. Prices may change at the restaurant."}
          {r.methods.includes("delivery") && r.deliveryArea ? <span className="mt-1 block text-muted">Delivers to: {r.deliveryArea}</span> : null}
        </p> : null}
        {r.acceptsEvents ? (
          <Link href={`${orderHref}?tab=event`} className="flex items-start gap-3 rounded-2xl border border-line bg-white p-4 text-sm text-ink hover:border-primary">
            <PartyPopper size={20} className="mt-0.5 shrink-0 text-primary" aria-hidden />
            <span><span className="block font-bold">Event place for up to {r.eventCapacity} guests</span>{r.eventDetails || "Ask about birthdays, reunions and group dinners."} <span className="font-semibold text-primary underline">Send an inquiry</span></span>
          </Link>
        ) : null}
      </div>

      <ListingContacts kind="restaurant" listingId={r._id} name={r.name} contacts={r.contacts} className="mt-3" />
      {r.freeListing ? <ListingInquiryForm kind="restaurant" listingId={r._id} name={r.name} className="mt-3" /> : null}

      <div className="mt-8"><RestaurantMenu r={r} /></div>

      {count > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 px-4 py-3 shadow-soft backdrop-blur sm:px-6">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
            <p className="min-w-0 text-sm text-ink"><ShoppingBag size={16} className="mr-1 inline text-primary" aria-hidden /><span className="font-bold">{count} {count === 1 ? "dish" : "dishes"}</span> · {pesoExact(subtotal)}</p>
            <Link href={orderHref} className={cn(btn.primary, "px-5 md:min-h-11")}>Checkout <ArrowRight size={16} aria-hidden /></Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
