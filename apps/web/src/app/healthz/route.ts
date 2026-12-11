import { api } from "@kadao/backend/api";
import { fetchQuery } from "convex/nextjs";
import { NextResponse } from "next/server";
import { TENANT } from "@/lib/tenant";

export async function GET() {
  const headers = new Headers({ "Cache-Control": "no-store" });
  // Netlify (production) builds with the release SHA; Vercel (staging) exposes the commit it deployed.
  const release = process.env.NEXT_PUBLIC_KADAO_RELEASE_SHA || process.env.VERCEL_GIT_COMMIT_SHA;
  if (release) headers.set("X-Kadao-Release", release);
  try {
    const { tenantReady, settingsReady, faresReady } = await fetchQuery(api.catalog.launchStatus, { tenantSlug: TENANT });
    const ready = tenantReady && settingsReady && faresReady;
    return NextResponse.json({ status: ready ? "ready" : "setup_required", tenantReady, settingsReady, faresReady }, { headers, status: ready ? 200 : 503 });
  } catch {
    return NextResponse.json({ status: "backend_unavailable" }, { headers, status: 503 });
  }
}
