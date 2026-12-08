"use client";

import { api } from "@kadao/backend/api";
import type { FunctionReturnType } from "convex/server";
import { useMutation, useQueries } from "convex/react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { DashboardMetric } from "@/components/ui/dashboard";
import { Card } from "@/components/ui/card";
import { Alert, btn, field, Pill } from "@/components/ui/console-ui";
import { manilaToday } from "@/lib/format";
import { useAction } from "./use-action";

type Health = FunctionReturnType<typeof api.admin.platformHealth>;
type Check = Health["checks"][number];

const badges = {
  ready: { tone: "success", label: "Ready" },
  setup: { tone: "warning", label: "Setup needed" },
  failed: { tone: "danger", label: "Check failed" },
  unknown: { tone: "neutral", label: "Inconclusive" },
  blocked: { tone: "warning", label: "Blocked by setup" },
  paused: { tone: "neutral", label: "Paused" },
} as const;

const destinations: Record<string, { href: string; label: string }> = {
  settings: { href: "/admin/settings", label: "Operations settings" },
  fees: { href: "/admin/fees", label: "Kadao Fees" },
  fares: { href: "/admin/fares", label: "Older TODA fares" },
  drivers: { href: "/admin/drivers", label: "Driver Queue" },
  stays: { href: "/admin/resorts", label: "Resorts" },
  restaurants: { href: "/admin/restaurants", label: "Restaurants" },
  guides: { href: "/admin/guides", label: "Guides" },
};

const impact: Record<string, string> = {
  settings: "Checkout fees, dispatch timers, and services that read operations rules.",
  fees: "Fee amounts shown and charged at checkout.",
  fares: "Official ride quotes and ride booking.",
  dispatch: "Driver check-ins, ride matching, and tour dispatch.",
  drivers: "Driver availability for rides and tours.",
  stays: "Online stay requests and room bookings.",
  payments: "Online checkout for payments that require a live gateway.",
};

export function PlatformHealth() {
  const onDate = manilaToday();
  const queries = useMemo(() => ({ health: { query: api.admin.platformHealth, args: { onDate } } }), [onDate]);
  const { health } = useQueries(queries) as { health: Health | Error | undefined };
  const [refresh, setRefresh] = useState(0);
  const [endpoint, setEndpoint] = useState<Check | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    const timeout = window.setTimeout(() => controller.abort(), 10_000);
    const update = (status: Check["status"], detail: string) => {
      if (!disposed) setEndpoint({ id: "endpoint", label: "Public Bolinao health endpoint", status, detail });
    };
    void fetch("/healthz", { cache: "no-store", signal: controller.signal }).then(async (response) => {
      const payload: unknown = await response.json();
      const status = payload && typeof payload === "object" && "status" in payload ? payload.status : null;
      if (response.ok && status === "ready") update("ready", "The web endpoint reached Convex and reports pilot readiness.");
      else if (response.status === 503 && status === "setup_required" && payload && typeof payload === "object") {
        const missing = Object.entries({ tenantReady: "town setup", settingsReady: "operations settings", faresReady: "published ride rates", terminalReady: "terminal and dispatch queues" })
          .filter(([key]) => (payload as Record<string, unknown>)[key] === false)
          .map(([, label]) => label);
        update("setup", missing.length ? `The web endpoint reached Convex. Missing: ${missing.join(", ")}.` : "The web endpoint reached Convex. Bolinao pilot setup is incomplete.");
      }
      else if (response.status === 503 && status === "backend_unavailable") update("failed", "The web endpoint could not read readiness from Convex.");
      else update("failed", `The public health endpoint returned an unexpected response (HTTP ${response.status}).`);
    }).catch(() => update("failed", controller.signal.aborted
      ? "The public health endpoint timed out."
      : "The public health endpoint did not respond with valid health data."))
      .finally(() => window.clearTimeout(timeout));
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [refresh]);

  const checks = health && !(health instanceof Error) ? health.checks : [];
  return (
    <div className="space-y-5">
      <Card className="space-y-3 p-5 sm:p-7">
        <h2 className="text-xl font-bold">Core services{health && !(health instanceof Error) ? ` · ${health.tenant}` : ""}</h2>
        <p className="text-sm text-muted">Review the prerequisites on blocked checks. First-time operations setup requires an published fee schedule. These checks do not place bookings or test live payments.</p>
        {health instanceof Error && <p role="alert" className="text-sm text-danger">The admin health API could not load. Check the deployment and Convex logs.</p>}
        {health === undefined && <p role="status" className="text-sm text-muted">Checking tenant setup…</p>}
        {!endpoint && <p role="status" className="text-sm text-muted">Checking the public endpoint?</p>}
        <button type="button" disabled={!endpoint} className={btn.outline} onClick={() => { setEndpoint(null); setRefresh((value) => value + 1); }}>
          Recheck public endpoint
        </button>
      </Card>
      {checks.length > 0 && <section aria-label="Readiness summary" className="grid gap-3 sm:grid-cols-3">
        <DashboardMetric label="Ready" value={checks.filter(({ status }) => status === "ready").length} />
        <DashboardMetric label="Needs attention" value={checks.filter(({ status }) => status !== "ready" && status !== "paused").length} />
        <DashboardMetric label="Paused" value={checks.filter(({ status }) => status === "paused").length} />
      </section>}
      <ul className="grid gap-3 md:grid-cols-2">
        {[...checks, ...(endpoint ? [endpoint] : [])].map((check) => {
          const action = destinations[check.id];
          const badge = badges[check.status];
          return (
            <li key={check.id}>
              <Card className="h-full space-y-2 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold">{check.label}</h3>
                  <Pill tone={badge.tone}>{badge.label}</Pill>
                </div>
                <p className="text-sm text-muted">{check.detail}</p>
                {impact[check.id] && check.status !== "ready" && check.status !== "paused" && <p className="text-sm"><span className="font-semibold">Affected</span> {impact[check.id]}</p>}
                {check.action && <DispatchSetup key={check.action} createTerminal={check.action === "create_terminal"} />}
                {check.status === "blocked" && (check.id === "settings"
                  ? <Link href="/admin/fees" className={btn.outline}>Set up and publish fees first</Link>
                  : <Link href="/admin/settings" className={btn.outline}>Publish Operations settings</Link>)}
                {action && (check.status === "setup" || check.status === "failed" || check.status === "unknown") && <Link href={action.href} className={btn.outline}>{action.label}</Link>}
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function DispatchSetup({ createTerminal }: { createTerminal: boolean }) {
  const setup = useMutation(api.admin.setupDispatch);
  const { pending, error, run } = useAction();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  return (
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      if (pending) return;
      const values = new FormData(event.currentTarget);
      const terminal = createTerminal
        ? { name, code, lat: Number(values.get("lat")), lng: Number(values.get("lng")) }
        : undefined;
      void run(() => setup(terminal ? { terminal } : {}));
    }}>
      {createTerminal && <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">Terminal (driver base) name
          <input required maxLength={80} className={field} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="text-sm font-semibold">Terminal check-in code
          <input required minLength={3} maxLength={32} pattern="[A-Za-z0-9\-]{3,32}" className={field} value={code} onChange={(event) => setCode(event.target.value)} />
        </label>
        <label className="text-sm font-semibold">Pickup latitude
          <input name="lat" type="number" required min={-90} max={90} step="any" className={field} />
        </label>
        <label className="text-sm font-semibold">Pickup longitude
          <input name="lng" type="number" required min={-180} max={180} step="any" className={field} />
        </label>
      </div>}
      {error && <Alert>{error}</Alert>}
      <button type="submit" className={btn.outline} disabled={pending}>{pending ? "Saving..." : createTerminal ? "Create terminal and queues" : "Initialize missing queues"}</button>
    </form>
  );
}
