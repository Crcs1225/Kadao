"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { useState } from "react";

import { Alert, Section } from "@/components/ui/console-ui";
import { useKeyedMutation } from "@kadao/ui/use-keyed-mutation";
import { pesoExact } from "@/lib/format";

import { toCentavos } from "./money-input";
import { useAction } from "./use-action";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

/** Give a tourist promo credit (up to ₱1,000), for example after a bad trip. It pays bookings only. Audited; the customer is told. */
export function PromoCredit() {
  const profile = useQuery(api.me.profile, {});
  if (profile?.activeRole !== "admin" && profile?.activeRole !== "super_admin") return null;
  return <PromoCreditForm />;
}

function PromoCreditForm() {
  const issue = useKeyedMutation(api.refunds.issuePromoCredit);
  const { error, pending, run } = useAction();
  const [account, setAccount] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const centavos = toCentavos(amount);
  return (
    <Section variant="admin" title="Give promo credit">
      <p className="mb-3 text-sm text-muted">Pays bookings only: it cannot be cashed out.</p>
      <form className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,3fr)_auto] sm:items-end" onSubmit={(e) => {
        e.preventDefault();
        setDone(null);
        void run(async () => {
          await issue({ account, amount: centavos, reason });
          setDone(`Added ${pesoExact(centavos)} to ${account.trim()}.`);
          setAccount(""); setAmount(""); setReason("");
        });
      }}>
        <label className="grid gap-1 text-sm font-semibold">Tourist&apos;s email<Input value={account} onChange={(e) => setAccount(e.target.value)} placeholder="name@example.com" /></label>
        <label className="grid gap-1 text-sm font-semibold">Amount (₱)<Input type="number" min="1" max="1000" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="grid gap-1 text-sm font-semibold">Reason (the tourist sees it)<Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Sorry for the late driver" /></label>
        <Button type="submit" disabled={pending || !account.trim() || !(centavos >= 100 && centavos <= 100_000) || reason.trim().length < 3}>
          {pending ? "Adding…" : "Add credit"}
        </Button>
      </form>
      {error ? <div className="mt-3"><Alert>{error}</Alert></div> : null}
      {done ? <p role="status" className="mt-3 text-sm font-semibold text-success">{done}</p> : null}
    </Section>
  );
}
