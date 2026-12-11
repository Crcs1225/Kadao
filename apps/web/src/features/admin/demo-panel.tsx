"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { Alert, Section } from "@/components/ui/console-ui";

import { useAction } from "./use-action";
import { PageLoading } from "@/components/ui/loading";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";

export function DemoPanel() {
  const status = useQuery(api.admin.demoStatus, {});
  const reset = useMutation(api.admin.resetDemo);
  const confirm = useConfirm();
  const { error, pending, run } = useAction();
  const [done, setDone] = useState<string | null>(null);
  if (!status) return <PageLoading />;
  return (
    <Section variant="admin" title="Reset demo data">
      <p className="text-sm text-muted">Deletes all bookings, reports, resort requests and settings changes and restores the starting demo state. Demo logins keep working; tourists who signed up by email start fresh.</p>
      {error ? <div className="mt-3"><Alert>{error}</Alert></div> : null}
      {done ? <p className="mt-3 text-sm text-success">{done}</p> : null}
      <Button disabled={pending || !status.resetAllowed}
        variant="destructive" className="mt-4"
        onClick={async () => {
          if (!(await confirm({ title: "Reset all demo data now?", body: "This cannot be undone.", confirmLabel: "Reset demo data", danger: true }))) return;
          setDone(null);
          void run(async () => {
            const r = await reset({});
            setDone(`Demo data reset. ${r.relinked} demo logins kept.`);
          });
        }}
 >
        Reset demo data
      </Button>
      {!status.resetAllowed ? <p className="mt-2 text-xs text-muted">Disabled on this deployment. Reset works locally and where DEMO_MODE=true (the hosted demo), never in production.</p> : null}
    </Section>
  );
}
