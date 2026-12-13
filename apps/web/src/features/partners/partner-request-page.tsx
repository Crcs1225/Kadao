"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";

import { Loading } from "@/components/ui/loading";
import { PageTitle } from "@/features/tourist/tourist-ui";

import { RequestAccessForm } from "./request-access-form";

/** Work with Kadao, for a signed-in tourist: the same request form, filled in with what the account already has. */
export function PartnerRequestPage() {
  const details = useQuery(api.me.details, {});
  return (
    <div className="min-w-0">
      <PageTitle title="Work with Kadao">
        Drive, run boat trips, guide or list your place. Send this request and Kadao calls you back to set up your partner account.
      </PageTitle>
      {details === undefined ? <Loading label="Loading…" /> : (
        <RequestAccessForm defaults={{ name: details?.name, phone: details?.phone ?? undefined }} />
      )}
    </div>
  );
}
