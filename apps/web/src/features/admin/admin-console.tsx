"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { Bell, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { AdminOverview } from "./admin-overview";
import { AdminPageHeader } from "./admin-page-header";
import { Input } from "@/components/ui/input";

const sectionHref = {
  "Driver Queue": "/admin/drivers",
  "Ride Rates": "/admin/rates",
  "Incidents": "/admin/incidents",
  "Settings": "/admin/settings",
} as const;

export function AdminConsole() {
  const [search, setSearch] = useState("");
  const urgent = useQuery(api.adminReports.hasUrgentReports, {});
  const router = useRouter();

  return (
    <>
      <AdminPageHeader title="Admin Dashboard">
        <div className="flex w-full items-center gap-3 sm:w-auto sm:gap-4">
          <label className="relative min-w-0 flex-1 sm:flex-none">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search dashboard records" placeholder="Search records..." className="min-h-11 w-full rounded-full bg-slate-100 py-2 pr-4 pl-10 text-sm sm:min-h-10 sm:w-64" />
          </label>
          <Link href="/admin/incidents" aria-label={urgent ? "View incidents, urgent reports open" : "View incidents"} className="relative grid size-11 shrink-0 place-items-center rounded-full bg-slate-100 text-muted hover:bg-primary-soft"><Bell size={20} />{urgent ? <span className="absolute top-2 right-2 size-2 rounded-full bg-danger ring-2 ring-white" /> : null}</Link>
        </div>
      </AdminPageHeader>
      <div className="flex-1 bg-cream p-4 sm:p-8">
        <AdminOverview openSection={(next) => router.push(sectionHref[next])} search={search} />
      </div>
    </>
  );
}
