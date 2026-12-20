"use client";

import { Button } from "@/components/ui/button";
import { setAnalyticsChoice, useAnalyticsChoice } from "@/lib/lead-tracking";
import Link from "next/link";
import { useSyncExternalStore } from "react";

const hydrationSubscribe = () => () => {};

export function AnalyticsSettings({ banner = false }: { banner?: boolean }) {
  const choice = useAnalyticsChoice();
  const hydrated = useSyncExternalStore(hydrationSubscribe, () => true, () => false);
  if (banner && (!hydrated || choice)) return null;
  return (
    <section aria-label="Analytics preferences" className={banner
      ? "fixed inset-x-3 bottom-3 z-40 mx-auto max-w-2xl rounded-2xl border border-line bg-white p-4 shadow-xl sm:p-5"
      : "mt-4 space-y-3"}>
      <p className="text-sm text-muted">
        {banner ? <>Allow optional analytics so Kadao can count visits and see which links people use? <Link href="/cookies" className="font-semibold underline">Cookies and storage</Link></>
          : <>Analytics preference: {choice === "allow" ? "allowed" : choice === "decline" ? "declined" : "off until you choose"}.</>}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => setAnalyticsChoice("decline")} disabled={!banner && choice === "decline"}>Decline analytics</Button>
        <Button type="button" variant="outline" onClick={() => setAnalyticsChoice("allow")} disabled={!banner && choice === "allow"}>Allow analytics</Button>
      </div>
    </section>
  );
}
