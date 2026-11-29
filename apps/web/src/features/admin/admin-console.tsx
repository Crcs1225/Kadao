"use client";

import { useState } from "react";

import { btn, PageHeader } from "@/components/ui/console-ui";

import { DemoPanel } from "./demo-panel";
import { DriversPanel } from "./drivers-panel";
import { FaresPanel } from "./fares-panel";
import { ReportsPanel } from "./reports-panel";
import { ResortsPanel } from "./resorts-panel";
import { SettingsPanel } from "./settings-panel";

const TABS = ["Settings", "Fare tables", "Drivers", "Resorts", "Reports", "Demo data"] as const;
type Tab = (typeof TABS)[number];

/** D-10 admin console: versioned settings and fares, verification, reports, demo reset. */
export function AdminConsole() {
  const [tab, setTab] = useState<Tab>("Settings");
  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="Admin" summary="Settings and fares are versioned: a change is a new version, and every booking keeps the version it was quoted with." />
      <nav className="flex flex-wrap gap-2" aria-label="Admin sections">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} aria-current={t === tab ? "page" : undefined} className={t === tab ? btn.primary : btn.outline}>
            {t}
          </button>
        ))}
      </nav>
      {tab === "Settings" ? <SettingsPanel /> : null}
      {tab === "Fare tables" ? <FaresPanel /> : null}
      {tab === "Drivers" ? <DriversPanel /> : null}
      {tab === "Resorts" ? <ResortsPanel /> : null}
      {tab === "Reports" ? <ReportsPanel /> : null}
      {tab === "Demo data" ? <DemoPanel /> : null}
    </div>
  );
}
