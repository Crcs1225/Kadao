"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import type { ReactNode } from "react";
import { Loading } from "@/components/ui/loading";
import { PublicCatalogGate } from "@/features/site/public-catalog-gate";

export function useConsoleReadiness() {
  const profile = useQuery(api.me.profile, {});
  return useQuery(api.catalog.launchStatus, profile && !profile.suspended ? { tenantSlug: profile.tenantSlug } : "skip");
}

export function ConsoleSetupGate({ children, terminal }: { children: ReactNode; terminal?: boolean }) {
  const profile = useQuery(api.me.profile, {});
  if (profile === undefined) return <Loading label="Checking your account…" />;
  if (!profile || profile.suspended) return <p role="status">This console requires an active Kadao account.</p>;
  return (
    <PublicCatalogGate tenantSlug={profile.tenantSlug} needsSettings needsTerminal={terminal}
      fallback={<p role="status" className="rounded-card bg-white p-6 text-ink">This feature will be available after the Kadao administrator completes {terminal ? "terminal and operations setup" : "operations setup"}.</p>}>
      {children}
    </PublicCatalogGate>
  );
}
