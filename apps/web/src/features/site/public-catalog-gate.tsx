"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { Component, type ReactNode } from "react";

import { Loading } from "@/components/ui/loading";
import { PageHero, TENANT } from "./site-parts";

function CatalogMessage({ unavailable }: { unavailable?: boolean }) {
  return (
    <PageHero eyebrow="Explore Bolinao" title="Listings are" accent={unavailable ? "temporarily unavailable." : "being prepared."}>
      {unavailable ? "Please try again in a few minutes." : "Check back for local listings and booking information."}
    </PageHero>
  );
}

class CatalogErrorBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? (this.props.fallback ?? <CatalogMessage unavailable />) : this.props.children;
  }
}

function CatalogAvailability({ children, needsPricing, fallback }: { children: ReactNode; needsPricing?: boolean; fallback?: ReactNode }) {
  const status = useQuery(api.catalog.launchStatus, { tenantSlug: TENANT });
  if (!status) return <Loading className="p-8" label="Loading listings" />;
  if (!status.tenantReady || (needsPricing && (!status.settingsReady || !status.faresReady))) return fallback ?? <CatalogMessage />;
  return children;
}

export function PublicCatalogGate(props: { children: ReactNode; needsPricing?: boolean; fallback?: ReactNode }) {
  return <CatalogErrorBoundary fallback={props.fallback}><CatalogAvailability {...props} /></CatalogErrorBoundary>;
}
