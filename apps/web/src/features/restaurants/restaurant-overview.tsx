"use client";

import { clockLabel, countOf, dayText } from "@kadao/core";
import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { BellRing, ChefHat, PartyPopper, Bike } from "lucide-react";

import { PageLoading } from "@/components/ui/loading";
import { Pill } from "@/components/ui/console-ui";
import { ListCard, MetricLink, TakingsCard } from "@/features/business/overview-ui";
import { ShareListingCard } from "@/features/business/share-listing-card";
import { MyVerifiedBadge, VerificationChecklist } from "@/features/business/verification-checklist";
import { PartnerTrafficCard } from "@/features/business/partner-traffic-card";
import { TrustPapersCard } from "@/features/business/trust-papers-card";
import { manilaToday, peso } from "@/lib/format";
import { useNow } from "@/lib/use-now";

import { METHOD_LABEL } from "./restaurant-directory";
import { RestaurantConsole } from "./restaurant-console";

const PHASE: Record<string, string> = { confirmed: "Confirmed", preparing: "Preparing", cooking: "Cooking", ready: "Ready", out_for_delivery: "On the way" };
const SETUP_LINKS = { permit: "/restaurant/settings#permit", payout: "/restaurant/payouts", approved: "/restaurant/settings", photo: "/restaurant/settings", menu: "/restaurant/menu", services: "/restaurant/settings", riders: "/restaurant/riders" };

/** The restaurant dashboard's first page: what needs you now, today's kitchen and your online takings. */
export function RestaurantOverview() {
  const today = manilaToday();
  const d = useQuery(api.businessDashboard.restaurant, { today });
  const now = useNow(30_000);
  if (d === undefined) return <PageLoading label="Loading your restaurant…" />;
  // No listing yet: the settings page shows the form to create one.
  if (d === null) return <RestaurantConsole section="settings" />;
  const c = d.counts;
  return (
    <div className="mx-auto max-w-[88rem] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{d.restaurant.name}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2"><MyVerifiedBadge /><Pill tone={d.restaurant.status === "approved" ? "success" : d.restaurant.status === "pending" ? "warning" : "danger"}>
          {d.restaurant.status === "approved" ? "Listed on Kadao" : d.restaurant.status === "pending" ? "Waiting for approval" : "Hidden"}
        </Pill></div>
      </header>

      <section aria-label="Today" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricLink href="/restaurant/orders" label="New orders to answer" value={c.needsReply} hint="Answer before the reply time" icon={<BellRing size={18} aria-hidden />} tone="bg-warning-soft text-warning" urgent={c.needsReply > 0} />
        <MetricLink href="/restaurant/orders" label="In the kitchen" value={c.inKitchen} hint="Confirmed, preparing or cooking" icon={<ChefHat size={18} aria-hidden />} tone="bg-primary-soft text-primary" />
        <MetricLink href="/restaurant/orders" label="Ready or on the way" value={c.readyOrOut} hint={`${c.servedToday} served today`} icon={<Bike size={18} aria-hidden />} tone="bg-success-soft text-success" />
        <MetricLink href="/restaurant/events" label="Event inquiries" value={c.eventInquiries} hint="Waiting for your terms" icon={<PartyPopper size={18} aria-hidden />} tone="bg-accent/30 text-ink" urgent={c.eventInquiries > 0} />
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <ListCard title="Needs your answer" href="/restaurant/orders" linkLabel="All orders" empty={d.needsReply.length ? null : "No new orders. New pre-orders appear here."}>
            {d.needsReply.map((o) => {
              const minutes = o.respondBy ? Math.max(0, Math.round((o.respondBy - now) / 60_000)) : null;
              return (
                <li key={o._id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                  <span className="min-w-0 flex-1">
                    <b>{o.guestFirstName}</b> · {o.code} · {METHOD_LABEL[o.fulfillment]}
                    <span className="block text-muted">{dayText(o.date)} at {clockLabel(o.time)} · {peso(o.total)}</span>
                  </span>
                  {minutes !== null ? <Pill tone={minutes < 30 ? "danger" : "warning"}>{minutes === 0 ? "Reply now" : `${minutes} min left`}</Pill> : null}
                </li>
              );
            })}
          </ListCard>
          <TakingsCard takings={d.takings} done={["order served", "orders served"]} heldHint="Until the order is served" />
        </div>
        <div className="min-w-0 space-y-5">
          <VerificationChecklist links={SETUP_LINKS} extra={d.setup.filter((i) => i.key !== "menu").map((i) => ({ ...i, id: i.key }))} />
          <ListCard title="Today's kitchen" href="/restaurant/orders" linkLabel="Open orders" empty={d.upNext.length ? null : "Nothing scheduled for today yet."}>
            {d.upNext.map((o) => (
              <li key={o._id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0"><b className="tabular-nums">{clockLabel(o.time)}</b> · {o.code} · {countOf(o.items, "item")}</span>
                <Pill tone={o.status === "ready" || o.status === "out_for_delivery" ? "success" : "primary"}>{PHASE[o.status] ?? o.status}</Pill>
              </li>
            ))}
          </ListCard>
        </div>
      </div>

      <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
        <PartnerTrafficCard />
        <TrustPapersCard />
        <ShareListingCard path={`/restaurants/${d.restaurant._id}`} name={d.restaurant.name} listed={d.restaurant.status === "approved"} />
      </div>
    </div>
  );
}
