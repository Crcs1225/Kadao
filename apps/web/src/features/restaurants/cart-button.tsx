"use client";

import { api } from "@kadao/backend/api";
import { useConvexAuth, useQuery } from "convex/react";
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

import { TENANT } from "@/features/site/site-parts";
import { pesoExact } from "@/lib/format";

import { useCart } from "./cart";
import { cartLines } from "./restaurant-menu";
import { Loading } from "@/components/ui/loading";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { btn } from "@/components/ui/button-styles";
import { cn } from "@/lib/cn";

/**
 * Cart icon with the number of dishes, opening the cart: change quantities, remove dishes, clear
 * it, or go to checkout. Names and prices come from the live menu (never from the stored cart).
 */
export function CartButton({ hideWhenEmpty = false, checkoutBase = "/dashboard/restaurants", browseHref = checkoutBase }: { hideWhenEmpty?: boolean; checkoutBase?: string; browseHref?: string }) {
  const { cart, count } = useCart();
  const [open, setOpen] = useState(false);
  if (hideWhenEmpty && count === 0) return null;
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button type="button" aria-label={count ? `Cart, ${count} ${count === 1 ? "dish" : "dishes"}` : "Cart, empty"}
        className="relative grid size-11 shrink-0 place-items-center rounded-full border border-line bg-white text-ink hover:border-primary hover:text-primary">
        <ShoppingBag size={20} aria-hidden />
        {count ? <span className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] leading-5 font-bold text-white" aria-hidden>{count > 99 ? "99+" : count}</span> : null}
      </button>
      </SheetTrigger>
      <SheetContent side="right" showCloseButton={false} aria-describedby={undefined} className="w-full gap-0 p-0 sm:max-w-md sm:rounded-l-[2rem]">
        <div className="flex h-full flex-col">
          <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <SheetTitle id="cart-title" className="inline-flex items-center gap-2 text-xl font-extrabold text-ink"><ShoppingBag size={20} className="text-primary" aria-hidden /> Your cart</SheetTitle>
            <Button type="button" aria-label="Close cart" variant="ghost" size="icon" className="rounded-full" onClick={() => setOpen(false)}><X size={20} aria-hidden /></Button>
          </header>
          {cart && count ? <CartBody restaurantId={cart.restaurantId} restaurantName={cart.restaurantName} checkoutBase={checkoutBase} onNavigate={() => setOpen(false)} /> : (
            <div className="grid flex-1 place-items-center p-8 text-center">
              <div>
                <p className="font-bold text-ink">Your cart is empty.</p>
                <p className="mt-1 text-sm text-muted">Add dishes from a restaurant&apos;s menu to pre-order them.</p>
                <Link href={browseHref} onClick={() => setOpen(false)} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-primary px-5 font-bold text-white">Browse restaurants</Link>
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function CartBody({ restaurantId, restaurantName, checkoutBase, onNavigate }: { restaurantId: string; restaurantName: string; checkoutBase: string; onNavigate: () => void }) {
  const auth = useConvexAuth();
  const profile = useQuery(api.me.profile, auth.isAuthenticated ? {} : "skip");
  const tenantSlug = profile?.tenantSlug ?? TENANT;
  const launch = useQuery(api.catalog.launchStatus, auth.isLoading || (auth.isAuthenticated && profile === undefined) ? "skip" : { tenantSlug });
  const paused = launch?.services?.restaurants === false;
  const r = useQuery(api.restaurants.get, launch && !paused ? { tenantSlug, restaurantId } : "skip");
  const { qty, set, clear, cart } = useCart();
  const confirm = useConfirm();
  if (paused) return (
    <p role="status" className="p-5 text-sm text-muted">Restaurant ordering is coming soon. Your cart will be here when it opens.</p>
  );
  if (r === undefined) return <Loading className="p-5" />;
  if (r === null) {
    return (
      <div className="space-y-3 p-5">
        <p className="text-sm text-ink">{restaurantName} is no longer taking orders.</p>
        <Button type="button" variant="outline" className="rounded-full font-bold" onClick={clear}>Clear cart</Button>
      </div>
    );
  }
  const lines = cartLines(r, qty);
  const unavailable = Object.entries(cart?.lines ?? {}).filter(([id, n]) => n > 0 && !lines.some((l) => l.dish._id === id)).length;
  const subtotal = lines.reduce((s, l) => s + l.qty * l.dish.price, 0);
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
        <p className="mb-3 text-sm font-semibold text-muted">From <span className="text-ink">{r.name}</span></p>
        {unavailable ? <p className="mb-3 rounded-2xl bg-warning-soft p-3 text-sm text-ink">{unavailable === 1 ? "A dish" : `${unavailable} dishes`} in your cart {unavailable === 1 ? "is" : "are"} no longer available and won&apos;t be ordered.</p> : null}
        <ul className="divide-y divide-line">
          {lines.map(({ dish, qty: n }) => (
            <li key={dish._id} className="flex items-center gap-3 py-3">
              {dish.photoUrl ? (
                // Convex or bundled demo image.
                // eslint-disable-next-line @next/next/no-img-element
                <img loading="lazy" decoding="async" src={dish.photoUrl} alt="" className="size-14 shrink-0 rounded-xl object-cover" />
              ) : null}
              <div className="min-w-0 flex-1">
                <p className="break-words font-bold text-ink">{dish.name}</p>
                <p className="text-sm text-muted tabular-nums">{pesoExact(dish.price)} · {pesoExact(dish.price * n)}</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button type="button" aria-label={n === 1 ? `Remove ${dish.name}` : `Fewer ${dish.name}`} className="grid size-9 place-items-center rounded-full border border-line" onClick={() => set(r, dish._id, n - 1)}>
                  {n === 1 ? <Trash2 size={15} aria-hidden /> : <Minus size={15} aria-hidden />}
                </button>
                <span className="w-6 text-center font-bold tabular-nums" aria-live="polite">{n}</span>
                <button type="button" aria-label={`More ${dish.name}`} className="grid size-9 place-items-center rounded-full bg-primary text-white" onClick={() => set(r, dish._id, n + 1)}><Plus size={15} aria-hidden /></button>
              </div>
            </li>
          ))}
        </ul>
        <Button type="button" variant="link" className="h-auto min-h-0 px-0 py-0 underline mt-3 text-sm text-danger" onClick={async () => { if (await confirm({ title: "Remove every dish from your cart?", confirmLabel: "Clear cart", danger: true })) clear(); }}>Clear cart</Button>
      </div>
      <footer className="shrink-0 space-y-3 border-t border-line px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <p className="flex justify-between text-base font-bold text-ink"><span>Subtotal</span><span className="tabular-nums">{pesoExact(subtotal)}</span></p>
        <p className="text-xs text-muted">Delivery fee (if any) and Kadao&apos;s booking fee are shown at checkout.</p>
        {lines.length ? (
          <Link href={`${checkoutBase}/${r._id}`} onClick={onNavigate} className={cn(btn.primary, "min-h-12 w-full md:min-h-12")}>
            Checkout <ArrowRight size={16} aria-hidden />
          </Link>
        ) : null}
      </footer>
    </>
  );
}
