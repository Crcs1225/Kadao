"use client";

import type { api } from "@kadao/backend/api";
import type { FunctionReturnType } from "convex/server";
import { Minus, Plus, UtensilsCrossed, Users } from "lucide-react";

import { pesoExact } from "@/lib/format";
import { HeartButton } from "@/features/favorites/heart-button";

import { useCart } from "./cart";
import { useConfirm } from "@/components/ui/confirm-dialog";

export type RestaurantDetail = NonNullable<FunctionReturnType<typeof api.restaurants.get>>;
type Dish = RestaurantDetail["menu"][number];

/** The live menu joined with the cart: only dishes still orderable count, at today's prices. */
export function cartLines(r: RestaurantDetail, qty: (restaurantId: string, itemId: string) => number) {
  return r.menu.filter((i) => i.orderable && qty(r._id, i._id) > 0).map((i) => ({ dish: i, qty: qty(r._id, i._id) }));
}

function DishPhoto({ url, name }: { url: string | null; name: string }) {
  if (!url) return null;
  // Convex storage URL (signed), so a plain <img>.
  // eslint-disable-next-line @next/next/no-img-element
  return <img loading="lazy" decoding="async" src={url} alt={name} className="size-20 shrink-0 rounded-xl object-cover" />;
}

function Stepper({ r, dish }: { r: RestaurantDetail; dish: Dish }) {
  const { qty, set, conflicts, cart } = useCart();
  const confirm = useConfirm();
  const n = qty(r._id, dish._id);
  const change = async (next: number) => {
    if (next > n && conflicts(r._id) && !(await confirm({ title: `Start a new cart for ${r.name}?`, body: `Your cart has dishes from ${cart?.restaurantName}. They will be removed.`, confirmLabel: "Start a new cart" }))) return;
    set(r, dish._id, next);
  };
  if (n === 0) {
    return (
      <button type="button" className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-bold text-white" onClick={() => change(1)}>
        <Plus size={15} aria-hidden /> Add to cart<span className="sr-only">: {dish.name}</span>
      </button>
    );
  }
  return (
    <span className="flex items-center gap-2">
      <button type="button" aria-label={`Fewer ${dish.name}`} className="grid size-10 place-items-center rounded-full border border-line bg-white" onClick={() => change(n - 1)}><Minus size={16} aria-hidden /></button>
      <span className="w-6 text-center font-bold tabular-nums" aria-live="polite">{n}</span>
      <button type="button" aria-label={`More ${dish.name}`} className="grid size-10 place-items-center rounded-full bg-primary text-white" onClick={() => change(n + 1)}><Plus size={16} aria-hidden /></button>
    </span>
  );
}

/** Menu grouped by category, with add-to-cart when the restaurant takes pre-orders. */
export function RestaurantMenu({ r }: { r: RestaurantDetail }) {
  const categories = [...new Set(r.menu.map((i) => i.category))];
  const canOrder = r.methods.length > 0;
  if (categories.length === 0) return <p className="text-muted">The menu is being prepared.</p>;
  return (
    <div className="space-y-8">
      {categories.map((c) => (
        <section key={c} aria-labelledby={`cat-${c}`}>
          <h2 id={`cat-${c}`} className="mb-3 text-xl font-bold text-ink">{c}</h2>
          <ul className="grid gap-3 lg:grid-cols-2">
            {r.menu.filter((i) => i.category === c).map((i) => (
              <li key={i._id} className={`flex gap-4 rounded-[1.5rem] border border-line bg-white p-4 ${i.available ? "" : "opacity-60"}`}>
                <DishPhoto url={i.photoUrl} name={i.name} />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-bold text-ink">{i.name}</h3>
                    <span className="flex shrink-0 items-center gap-2"><p className="font-bold tabular-nums text-ink">{pesoExact(i.price)}</p><HeartButton kind="dish" targetId={i._id} name={i.name} className="size-9" /></span>
                  </div>
                  {i.description ? <p className="text-sm text-muted">{i.description}</p> : null}
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                    <p className="flex flex-wrap gap-2 text-xs">
                      {i.serves && i.serves > 1 ? <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2 py-0.5 text-muted"><Users size={12} aria-hidden />Good for {i.serves}</span> : null}
                      {!i.available ? <span className="rounded-full bg-cream px-2 py-0.5 font-bold text-muted">Not available today</span> : null}
                    </p>
                    {canOrder && i.orderable ? <Stepper r={r} dish={i} /> : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function RestaurantPhoto({ url, name, className }: { url: string | null; name: string; className: string }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img loading="lazy" decoding="async" src={url} alt={name} className={`${className} object-cover`} />
  ) : (
    <span className={`${className} flex items-center justify-center bg-pink/50`} aria-hidden>
      <UtensilsCrossed size={28} className="text-primary" />
    </span>
  );
}
