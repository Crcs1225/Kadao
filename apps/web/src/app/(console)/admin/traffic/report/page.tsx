"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { periodFor, TrafficReportPage } from "@/features/admin/traffic-panel";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function Report() {
  const params = useSearchParams();
  const listing = params.get("listing") ?? "";
  const fallback = periodFor(30);
  const from = DATE.test(params.get("from") ?? "") ? params.get("from")! : fallback.from;
  const to = DATE.test(params.get("to") ?? "") ? params.get("to")! : fallback.to;
  if (!listing) return <p className="p-8 text-sm text-muted">Choose a business on the Traffic We Send page.</p>;
  return <TrafficReportPage listingId={listing} from={from} to={to} />;
}

export default function Page() {
  return <Suspense fallback={<p className="p-8 text-sm text-muted">Loading report…</p>}><Report /></Suspense>;
}
