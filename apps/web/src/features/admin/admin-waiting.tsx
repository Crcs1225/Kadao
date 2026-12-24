"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { AlertTriangle, Award, Bug, Building2, Camera, ChevronRight, CircleCheck, FileCheck, Handshake, Inbox, MessageSquare, QrCode, ScanLine, Send, ShieldAlert, Siren, Star, Undo2, UserCheck, UserCog, Users, UtensilsCrossed, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { Skeleton } from "@/components/ui/skeleton";
import { dashboardCard } from "@/components/ui/dashboard";
import { cn } from "@/lib/cn";
import { manilaToday } from "@/lib/format";

type Counts = FunctionReturnType<typeof api.adminAnalytics.waiting>["counts"];
type Item = { key: keyof Counts; label: string; hint: string; href: string; icon: LucideIcon; urgent?: boolean };

/** What an admin does next, the most urgent first: people in danger, then other people's money, then people who wait. */
export const WAITING_ITEMS: readonly Item[] = [
  { key: "sos", label: "SOS alerts", hint: "Call the person now", href: "/admin/incidents", icon: Siren, urgent: true },
  { key: "urgentReports", label: "Urgent safety reports", hint: "Read and act today", href: "/admin/incidents", icon: ShieldAlert, urgent: true },
  { key: "qrPayments", label: "QR payments to confirm", hint: "Check the money arrived", href: "/admin/payments", icon: QrCode },
  { key: "refundsToSend", label: "Refunds to send back", hint: "Send from Kadao's wallet", href: "/admin/refunds", icon: Undo2 },
  { key: "cashouts", label: "Cash-out requests", hint: "Credit wanted in cash", href: "/admin/refunds?tab=requests", icon: Wallet },
  { key: "stayRefunds", label: "Stay refunds to decide", hint: "Call the guest and the place", href: "/admin/refunds?tab=stays", icon: Undo2 },
  { key: "missedScans", label: "Stays and tours never scanned", hint: "Ask if the visit happened", href: "/admin/refunds?tab=missed", icon: ScanLine },
  { key: "disputes", label: "Money complaints", hint: "Reply to the tourist", href: "/admin/disputes", icon: AlertTriangle },
  { key: "claims", label: "Restaurant refunds to decide", hint: "Kadao has the last word", href: "/admin/disputes", icon: UtensilsCrossed },
  { key: "chats", label: "Reported chats", hint: "Read the chat, then close it", href: "/admin/disputes", icon: MessageSquare },
  { key: "reports", label: "Other reports", hint: "Lost items and complaints", href: "/admin/incidents", icon: ShieldAlert },
  { key: "applications", label: "Partner applications", hint: "Check papers and answer", href: "/admin/applications", icon: Handshake },
  { key: "drivers", label: "Drivers to verify", hint: "Check license and OR/CR", href: "/admin/drivers", icon: UserCheck },
  { key: "guides", label: "Guides to verify", hint: "Approve or decline", href: "/admin/guides", icon: Users },
  { key: "certificates", label: "Guide certificates", hint: "Check the new number", href: "/admin/guides", icon: FileCheck },
  { key: "restaurants", label: "Restaurants to approve", hint: "Hidden until approved", href: "/admin/restaurants", icon: UtensilsCrossed },
  { key: "stayPermits", label: "Stay permits", hint: "Check the date and copy", href: "/admin/resorts", icon: Building2 },
  { key: "restaurantPermits", label: "Restaurant permits", hint: "Check the date and copy", href: "/admin/restaurants", icon: FileCheck },
  { key: "trustedPapers", label: "Kadao Trusted papers", hint: "For the gold badge", href: "/admin/trusted", icon: Award },
  { key: "stayReviews", label: "Guest reviews", hint: "Hidden until you check", href: "/admin/resorts", icon: Star },
  { key: "photos", label: "Visitor photos", hint: "Hidden until you check", href: "/admin/visitor-photos", icon: Camera },
  { key: "inquiries", label: "Customer inquiries", hint: "Pass on to the business", href: "/admin/listing-inquiries", icon: Send },
  { key: "accessRequests", label: "Join requests", hint: "Businesses that want to join", href: "/admin/leads", icon: Inbox },
  { key: "accountRequests", label: "Account change requests", hint: "Answer the person", href: "/admin/users", icon: UserCog },
  { key: "bugReports", label: "Bug reports", hint: "Problems testers found", href: "/admin/bug-reports", icon: Bug },
];

/** Counts of everything waiting. Skipped for anyone who is not an admin. */
export function useAdminWaiting(enabled = true) {
  return useQuery(api.adminAnalytics.waiting, enabled ? { onDate: manilaToday() } : "skip");
}

export const waitingText = (count: number, limit: number) => count >= limit ? `${limit - 1}+` : count.toLocaleString("en-PH");

/** How much waits on each admin page (the numbers in the side menu), and whether any of it is urgent. */
export function waitingByPage(counts: Counts): Map<string, { count: number; urgent: boolean }> {
  const pages = new Map<string, { count: number; urgent: boolean }>();
  for (const { key, href, urgent } of WAITING_ITEMS) {
    if (!counts[key]) continue;
    const page = href.split("?")[0]!;
    const before = pages.get(page) ?? { count: 0, urgent: false };
    pages.set(page, { count: before.count + counts[key], urgent: before.urgent || Boolean(urgent) });
  }
  return pages;
}

/** The first thing on the dashboard: what to do now, each with a link to where it is done. */
export function NeedsYouNow() {
  const data = useAdminWaiting();
  const items = data ? WAITING_ITEMS.filter((item) => data.counts[item.key] > 0) : [];

  return (
    <section aria-labelledby="needs-you" aria-busy={data === undefined} className={cn(dashboardCard, "p-5 sm:p-8")}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="needs-you" className="text-lg font-bold text-ink">Needs you now</h2>
        {items.length ? <p className="text-sm text-muted">Most urgent first</p> : null}
      </div>
      {data === undefined ? (
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Checking what waits for you…">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[4.5rem] rounded-2xl" />)}
        </div>
      ) : items.length === 0 ? (
        <p className="mt-4 flex items-center gap-3 text-sm text-muted">
          <CircleCheck className="size-10 shrink-0 rounded-full bg-success-soft p-2 text-success" aria-hidden="true" />
          <span><b className="text-ink">All clear.</b> Nothing waits for you. New work shows here by itself.</span>
        </p>
      ) : (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map(({ key, label, hint, href, icon: Icon, urgent }) => (
            <li key={key}>
              <Link href={href} className={cn("flex h-full min-h-[4.5rem] items-center gap-3 rounded-2xl border p-3 transition-colors", urgent ? "border-danger/30 bg-danger-soft hover:border-danger" : "border-line bg-white hover:border-primary hover:bg-primary-soft")}>
                <Icon className={cn("size-11 shrink-0 rounded-xl p-2.5", urgent ? "bg-white text-danger" : "bg-accent/25 text-ink")} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-ink">{label}</span>
                  <span className="block text-xs text-muted">{hint}</span>
                </span>
                <span className={cn("text-xl font-bold tabular-nums", urgent ? "text-danger" : "text-primary")}>{waitingText(data.counts[key], data.limit)}</span>
                <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
