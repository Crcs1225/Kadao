import { api } from "@kadao/backend/api";
import { fetchQuery } from "convex/nextjs";
import { NextResponse } from "next/server";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    const { tenantReady, settingsReady, faresReady } = await fetchQuery(api.catalog.launchStatus, { tenantSlug: "bolinao" });
    const ready = tenantReady && settingsReady && faresReady;
    return NextResponse.json({ status: ready ? "ready" : "setup_required", tenantReady, settingsReady, faresReady }, { headers, status: ready ? 200 : 503 });
  } catch {
    return NextResponse.json({ status: "backend_unavailable" }, { headers, status: 503 });
  }
}
