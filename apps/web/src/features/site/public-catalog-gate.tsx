"use client";

import { api } from "@kadao/backend/api";
import { SERVICE_LABELS, type LaunchService } from "@kadao/core";
import { useConvexAuth, useQuery } from "convex/react";
import { Component, createContext, useContext, type ReactNode } from "react";

import { Loading } from "@/components/ui/loading";
import { PageHero, TENANT } from "./site-parts";

function CatalogMessage({ unavailable }: { unavailable?: boolean }) {
  return (
    <PageHero eyebrow="Explore Bolinao" title="Listings are" accent={unavailable ? "temporarily unavailable." : "being prepared."}>
      {unavailable ? "Please try again in a few minutes." : "Check back for local listings and booking information."}
    </PageHero>
  );
}

export class CatalogErrorBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? (this.props.fallback ?? <CatalogMessage unavailable />) : this.props.children;
  }
}

type CatalogGateProps = {
  children: ReactNode;
  tenantSlug?: string;
  needsPricing?: boolean;
  needsSettings?: boolean;
  fallback?: ReactNode;
  service?: LaunchService;
  accountTenant?: boolean;
  /** The children already hold what the server read: show them while the live status loads. */
  hasContent?: boolean;
};

const CatalogTenant = createContext<string>(TENANT);
export const useCatalogTenant = () => useContext(CatalogTenant);

function CatalogAvailability({ children, tenantSlug = TENANT, needsPricing, needsSettings, fallback, service, hasContent }: CatalogGateProps) {
  const status = useQuery(api.catalog.launchStatus, { tenantSlug });
  // The same place in the tree before and after the status arrives, so nothing on the page starts over.
  const content = <CatalogTenant.Provider value={tenantSlug}>{children}</CatalogTenant.Provider>;
  if (!status) return hasContent ? content : <Loading className="p-8" label="Loading availability" />;
  if (service && status.services?.[service] === false) {
    return <section role="status" className="mx-auto my-8 w-full max-w-3xl rounded-card border border-line bg-white p-6 sm:p-8">
      <h1 className="text-2xl font-bold text-ink">{SERVICE_LABELS[service]} are coming soon</h1>
      <p className="mt-2 text-sm text-muted">Check back when this service opens in Bolinao.</p>
    </section>;
  }
  if (!status.tenantReady || ((needsPricing || needsSettings) && !status.settingsReady) ||
      (needsPricing && !status.faresReady)) return fallback ?? <CatalogMessage />;
  return content;
}

function AccountCatalogAvailability(props: CatalogGateProps) {
  const auth = useConvexAuth();
  const profile = useQuery(api.me.profile, auth.isAuthenticated ? {} : "skip");
  if (auth.isLoading || (auth.isAuthenticated && profile === undefined)) return <Loading label="Loading your account" />;
  if (!profile) return props.fallback ?? <CatalogMessage unavailable />;
  return <CatalogAvailability {...props} tenantSlug={profile.tenantSlug} />;
}

export function PublicCatalogGate(props: CatalogGateProps) {
  return <CatalogErrorBoundary fallback={props.fallback}>
    {props.accountTenant ? <AccountCatalogAvailability {...props} /> : <CatalogAvailability {...props} />}
  </CatalogErrorBoundary>;
}
