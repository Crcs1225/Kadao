import { api } from "@kadao/backend/api";
import { fetchQuery } from "convex/nextjs";
import { NextResponse } from "next/server";

export async function GET() {
  const headers = new Headers({ "Cache-Control": "no-store" });
  // Netlify (production) builds with the release SHA; Vercel (staging) exposes the commit it deployed.
  const release = process.env.NEXT_PUBLIC_KADAO_RELEASE_SHA || process.env.VERCEL_GIT_COMMIT_SHA;
  if (release) headers.set("X-Kadao-Release", release);
  try {
    const { tenantReady, settingsReady, faresReady, terminalReady } = await fetchQuery(api.catalog.launchStatus, { tenantSlug: "bolinao" });
    const ready = tenantReady && settingsReady && faresReady && terminalReady;
    return NextResponse.json({ status: ready ? "ready" : "setup_required", tenantReady, settingsReady, faresReady, terminalReady }, { headers, status: ready ? 200 : 503 });
  } catch {
    return NextResponse.json({ status: "backend_unavailable" }, { headers, status: 503 });
  }
}
