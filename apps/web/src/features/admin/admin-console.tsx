"use client";

import { api } from "@kadao/backend/api";
import { dayText } from "@kadao/core";
import { useQuery } from "convex/react";
import { Bell } from "lucide-react";
import Link from "next/link";

import { manilaToday } from "@/lib/format";

import { AdminOverview } from "./admin-overview";
import { AdminPageHeader } from "./admin-page-header";

export function AdminConsole() {
  const unread = useQuery(api.notifications.unreadCount, {});

  return (
    <>
      <AdminPageHeader title="Dashboard">
        <div className="flex items-center gap-3">
          <p className="text-sm text-muted">{dayText(manilaToday(), true)}</p>
          <Link href="/admin/updates" aria-label={unread ? `Updates, ${unread} unread` : "Updates"} className="relative grid size-11 shrink-0 place-items-center rounded-full bg-slate-100 text-muted hover:bg-primary-soft hover:text-primary">
            <Bell size={20} aria-hidden="true" />
            {unread ? <span className="absolute top-2 right-2 size-2.5 rounded-full bg-danger ring-2 ring-white" /> : null}
          </Link>
        </div>
      </AdminPageHeader>
      <div className="flex-1 bg-slate-50 p-4 sm:p-8">
        <AdminOverview />
      </div>
    </>
  );
}
