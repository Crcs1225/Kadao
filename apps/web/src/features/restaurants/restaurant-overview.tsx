"use client";

import { clockLabel, dayText } from "@kadao/core";
import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { BellRing, ChefHat, PartyPopper, Bike } from "lucide-react";
import Link from "next/link";

import { PageLoading } from "@/components/ui/loading";
import { Pill } from "@/components/ui/console-ui";
import { ListCard, MetricLink, SetupChecklist, TakingsCard } from "@/features/business/overview-ui";
import { ShareListingCard } from "@/features/business/share-listing-card";
import { VerificationChecklist } from "@/features/business/verification-checklist";
import { PartnerTrafficCard } from "@/features/business/partner-traffic-card";
import { TrustPapersCard } from "@/features/business/trust-papers-card";
import { manilaToday, peso } from "@/lib/format";
import { useNow } from "@/lib/use-now";

import { METHOD_LABEL } from "./restaurant-directory";
import { RestaurantConsole } from "./restaurant-console";

const PHASE: Record<string, string> = { confirmed: "Confirmed", preparing: "Preparing", cooking: "Cooking", ready: "Ready", out_for_delivery: "On the way" };
const SETUP_LINKS = { approved: "/restaurant/settings", photo: "/restaurant/settings", menu: "/restaurant/menu", services: "/restaurant/settings", riders: "/restaurant/riders" };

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
          <p className="text-sm font-semibold text-primary">Restaurant dashboard</p>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{d.restaurant.name}</h1>
        </div>
        <Pill tone={d.restaurant.status === "approved" ? "success" : d.restaurant.status === "pending" ? "warning" : "danger"}>
          {d.restaurant.status === "approved" ? "Listed on Kadao" : d.restaurant.status === "pending" ? "Waiting for approval" : "Hidden"}
        </Pill>
      </header>

      <section aria-label="Today" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
          <VerificationChecklist links={{ permit: "/restaurant/settings#permit", payout: "/restaurant/payouts", menu: "/restaurant/menu" }} />
          <SetupChecklist items={d.setup} links={SETUP_LINKS} />
          <TrustPapersCard />
          <PartnerTrafficCard />
          <ShareListingCard path={`/restaurants/${d.restaurant._id}`} name={d.restaurant.name} listed={d.restaurant.status === "approved"} />
          <ListCard title="Today's kitchen" href="/restaurant/orders" linkLabel="Open orders" empty={d.upNext.length ? null : "Nothing scheduled for today yet."}>
            {d.upNext.map((o) => (
              <li key={o._id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0"><b className="tabular-nums">{o.time}</b> · {o.code} · {o.items} item{o.items === 1 ? "" : "s"}</span>
                <Pill tone={o.status === "ready" || o.status === "out_for_delivery" ? "success" : "primary"}>{PHASE[o.status] ?? o.status}</Pill>
              </li>
            ))}
          </ListCard>
          <nav aria-label="Shortcuts" className="grid grid-cols-2 gap-2 text-sm font-semibold">
            {[["Edit menu", "/restaurant/menu"], ["Riders", "/restaurant/riders"], ["Settings", "/restaurant/settings"], ["Public page", `/restaurants/${d.restaurant._id}`]].map(([label, href]) => (
              <Link key={href} href={href} className="flex min-h-11 items-center justify-center rounded-2xl border border-line bg-white px-3 text-ink transition hover:border-primary hover:text-primary">{label}</Link>
            ))}
          </nav>
        </div>
      </div>
    </div>
  );
}
