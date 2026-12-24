"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { Check } from "lucide-react";
import Link from "next/link";

import { btn, Pill, Section } from "@/components/ui/console-ui";
import { useConsoleReadiness } from "@/features/auth/console-readiness";
import { cn } from "@/lib/cn";

export type SetupStep = "fees" | "settings" | "rates";

/**
 * The three things a Super Admin publishes before tourists can book, and which one is next. Each has its own page, so
 * a published fee schedule alone looks finished while nothing uses it yet. Gone once all three are done.
 */
export function SetupSteps({ here }: { here?: SetupStep }) {
  const launch = useConsoleReadiness();
  const fees = useQuery(api.fees.adminSummary, {});
  const demand = useQuery(api.rideRequests.demand, {});
  if (!launch || !fees || (launch.settingsReady && launch.faresReady)) return null;

  const feesDone = fees.published !== null || launch.settingsReady;
  const steps: { id: SetupStep; title: string; href: string; done: boolean; text: string; action: string }[] = [
    {
      id: "fees", title: "Kadao fees", href: "/admin/fees", done: feesDone, action: fees.pendingVersion !== null ? "Publish fees" : "Set fees",
      text: fees.published ? `Version ${fees.published.version} is published.` : feesDone ? "Done." : fees.pendingVersion !== null ? `Draft version ${fees.pendingVersion} is saved but not published.` : "What Kadao charges. ₱0 is fine.",
    },
    {
      id: "settings", title: "Booking rules", href: "/admin/settings", done: launch.settingsReady, action: "Publish rules",
      text: launch.settingsReady ? "Published and in use." : "Not in use yet. Until then your fees are not used, and nobody can book.",
    },
    {
      id: "rates", title: "Ride prices", href: "/admin/rates", done: launch.faresReady, action: "Publish prices",
      text: launch.faresReady ? "Published and in use." : "Not published yet. Until then tourists can only save a ride and be reminded.",
    },
  ];
  const left = steps.filter((step) => !step.done).length;
  const next = steps.find((step) => !step.done)?.id;
  const done = steps.filter((step) => step.done);

  return (
    <Section variant="admin" title={`Bookings are not fully open yet: ${left} step${left === 1 ? "" : "s"} left`}>
      {demand?.waiting ? <p className="mb-3 text-sm text-ink"><b>{demand.waiting} saved {demand.waiting === 1 ? "ride is" : "rides are"} waiting.</b>{demand.places.length ? ` Most asked: ${demand.places.map((p) => `${p.name} (${p.count})`).join(", ")}.` : ""}</p> : null}
      <ol className="space-y-3">
        {steps.filter((step) => !step.done).map((step, i) => (
          <li key={step.id} className={cn("flex flex-wrap items-center gap-3 rounded-card border p-4", step.id === next ? "border-primary bg-primary-soft" : "border-line")}>
            <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-white text-sm font-bold text-ink ring-1 ring-line">
              {i + 1}
            </span>
            <div className="min-w-0 flex-1 basis-48">
              <p className="flex flex-wrap items-center gap-2 font-bold text-ink">{step.title} <Pill tone="warning">To do</Pill></p>
              <p className="text-sm text-muted">{step.text}</p>
            </div>
            {step.id === here ? <span className="text-sm font-semibold text-primary">On this page</span>
              : <Link href={step.href} className={step.id === next ? btn.primary : btn.outline}>{step.action}</Link>}
          </li>
        ))}
      </ol>
      {done.length ? <p className="mt-3 flex items-center gap-2 text-sm text-muted"><Check size={16} className="shrink-0 text-success" aria-hidden="true" />Done: {done.map((step) => step.title).join(", ")}</p> : null}
    </Section>
  );
}
