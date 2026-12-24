"use client";

import { api } from "@kadao/backend/api";
import type { FunctionReturnType } from "convex/server";
import { useQueries } from "convex/react";
import { ChevronDown, CircleAlert, CircleCheck, CirclePause } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Alert, btn, Pill } from "@/components/ui/console-ui";
import { Loading } from "@/components/ui/loading";
import { manilaToday } from "@/lib/format";

import { EmailHealthCard } from "./email-health-card";

type Health = FunctionReturnType<typeof api.admin.platformHealth>;
type Check = Health["checks"][number];

const BADGE = {
  setup: { tone: "warning", label: "To do" },
  blocked: { tone: "warning", label: "Do another step first" },
  failed: { tone: "danger", label: "Not working" },
  unknown: { tone: "neutral", label: "Please check" },
} as const;

/** Where each check is put right. */
const FIX: Record<string, { href: string; label: string }> = {
  settings: { href: "/admin/settings", label: "Open Settings" },
  fees: { href: "/admin/fees", label: "Open Kadao fees" },
  rates: { href: "/admin/rates", label: "Open Ride prices" },
  drivers: { href: "/admin/drivers", label: "Open Drivers" },
  stays: { href: "/admin/resorts", label: "Open Stays" },
  restaurants: { href: "/admin/restaurants", label: "Open Restaurants" },
  guides: { href: "/admin/guides", label: "Open Guides" },
  tours: { href: "/admin/data", label: "Open All records" },
  payments: { href: "/admin/payments", label: "Open Payments" },
};
/** A blocked check is put right on the page of the step before it. */
const FIRST: Record<string, { href: string; label: string }> = { settings: FIX.fees!, fees: FIX.settings! };

export function PlatformHealth() {
  const onDate = manilaToday();
  const queries = useMemo(() => ({ health: { query: api.admin.platformHealth, args: { onDate } } }), [onDate]);
  const { health } = useQueries(queries) as { health: Health | Error | undefined };
  const [refresh, setRefresh] = useState(0);
  const [website, setWebsite] = useState<Check | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    const timeout = window.setTimeout(() => controller.abort(), 10_000);
    const update = (status: Check["status"], detail: string) => {
      if (!disposed) setWebsite({ id: "website", label: "Website", status, detail });
    };
    // 503 "setup_required" means the site works and says what is still to publish: those steps have their own check.
    void fetch("/healthz", { cache: "no-store", signal: controller.signal }).then(async (response) => {
      const payload: unknown = await response.json();
      const status = payload && typeof payload === "object" && "status" in payload ? payload.status : null;
      if ((response.ok && status === "ready") || (response.status === 503 && status === "setup_required")) update("ready", "The website is up and can reach Kadao's data.");
      else if (response.status === 503 && status === "backend_unavailable") update("failed", "The website is up but cannot reach Kadao's data. Tell your developer.");
      else update("failed", `The website gave an unexpected answer (code ${response.status}). Tell your developer.`);
    }).catch(() => update("failed", controller.signal.aborted
      ? "The website took too long to answer. Check your internet, then try again."
      : "The website did not answer. Check your internet, then try again."))
      .finally(() => window.clearTimeout(timeout));
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [refresh]);

  const broken = health instanceof Error;
  const checks = health && !broken ? [...(website ? [website] : []), ...health.checks] : website ? [website] : [];
  const todo = checks.filter((check): check is Check & { status: keyof typeof BADGE } => check.status !== "ready" && check.status !== "paused")
    .sort((a, b) => Number(b.status === "failed") - Number(a.status === "failed"));
  const working = checks.filter(({ status }) => status === "ready");
  const paused = checks.filter(({ status }) => status === "paused");
  const loading = health === undefined || !website;

  return (
    <div className="space-y-5">
      <Card as="section" aria-labelledby="system-now" className="p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="system-now" className="flex items-center gap-3 text-xl font-bold">
            {loading ? null : todo.length ? <CircleAlert className="size-10 shrink-0 rounded-full bg-warning-soft p-2 text-warning" aria-hidden="true" />
              : <CircleCheck className="size-10 shrink-0 rounded-full bg-success-soft p-2 text-success" aria-hidden="true" />}
            {loading ? "Checking…" : todo.length ? `${todo.length} ${todo.length === 1 ? "thing needs" : "things need"} you` : "Everything is ready"}
          </h2>
          <Button type="button" disabled={!website} variant="outline" onClick={() => { setWebsite(null); setRefresh((value) => value + 1); }}>Check again</Button>
        </div>
        {broken ? <div className="mt-4"><Alert>The checks could not load. Reload the page; if it stays, tell your developer.</Alert></div> : null}
        {loading ? <Loading label="Checking…" className="mt-4" /> : todo.length ? (
          <ul className="mt-5 space-y-3">
            {todo.map((check) => {
              const fix = check.status === "blocked" ? FIRST[check.id] ?? FIX[check.id] : FIX[check.id];
              return (
                <li key={check.id} className="flex flex-wrap items-center gap-3 rounded-card border border-line p-4">
                  <div className="min-w-0 flex-1 basis-56">
                    <h3 className="flex flex-wrap items-center gap-2 font-bold text-ink">{check.label} <Pill tone={BADGE[check.status].tone}>{BADGE[check.status].label}</Pill></h3>
                    <p className="text-sm text-muted">{check.detail}</p>
                  </div>
                  {fix ? <Link href={fix.href} className={btn.outline}>{fix.label}</Link> : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </Card>

      {working.length ? (
        <Card as="section" className="overflow-hidden">
          <Collapsible>
            <CollapsibleTrigger className="group flex w-full items-center gap-3 px-5 py-5 text-left sm:px-8">
              <CircleCheck size={20} className="shrink-0 text-success" aria-hidden="true" />
              <h2 className="flex-1 font-bold">{working.length} working{paused.length ? `, ${paused.length} not in use` : ""}</h2>
              <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-muted transition-transform group-data-[state=open]:rotate-180" />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ul className="divide-y divide-line border-t border-line px-5 sm:px-8">
                {[...working, ...paused].map((check) => (
                  <li key={check.id} className="flex items-start gap-3 py-3 text-sm">
                    {check.status === "ready" ? <CircleCheck size={18} className="mt-0.5 shrink-0 text-success" aria-label="Working" /> : <CirclePause size={18} className="mt-0.5 shrink-0 text-muted" aria-label="Not in use" />}
                    <span><b className="text-ink">{check.label}</b><span className="block text-muted">{check.detail}</span></span>
                  </li>
                ))}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        </Card>
      ) : null}

      <EmailHealthCard canEdit />
    </div>
  );
}
