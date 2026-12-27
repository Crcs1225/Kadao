"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { blogAdsOn, setAdsChoice, useAdsChoice } from "@/lib/ads";
import { useAnalyticsChoice } from "@/lib/lead-tracking";

const hydrationSubscribe = () => () => {};

/** Asks about ads on the blog (banner, after the analytics question is answered), or changes the answer (cookies page). */
export function AdsSettings({ banner = false }: { banner?: boolean }) {
  const choice = useAdsChoice();
  const analytics = useAnalyticsChoice();
  const hydrated = useSyncExternalStore(hydrationSubscribe, () => true, () => false);
  if (!blogAdsOn() || (banner && (!hydrated || choice || !analytics))) return null;
  return (
    <section aria-label="Ad preferences" className={banner
      ? "fixed inset-x-3 bottom-3 z-40 mx-auto max-w-2xl rounded-2xl border border-line bg-white p-4 shadow-xl sm:p-5"
      : "mt-4 space-y-3"}>
      <p className="text-sm text-muted">
        {banner ? <>Allow Google ads on our blog? They help pay for these free stories, and Google uses cookies to show them. <Link href="/cookies" className="font-semibold underline">Cookies and storage</Link></>
          : <>Blog ads preference: {choice === "allow" ? "allowed" : choice === "decline" ? "declined" : "off until you choose"}.</>}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => setAdsChoice("decline")} disabled={!banner && choice === "decline"}>Decline ads</Button>
        <Button type="button" variant="outline" onClick={() => setAdsChoice("allow")} disabled={!banner && choice === "allow"}>Allow ads</Button>
      </div>
    </section>
  );
}
