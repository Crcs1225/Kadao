"use client";

import { Check, Copy, ExternalLink } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { dashboardCard } from "@/components/ui/dashboard";

const noSubscribe = () => () => {};
/** This site's own address (staging or production), read in the browser only. */
const useOrigin = () => useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button type="button" variant="outline" size="sm" disabled={!text} onClick={() => {
      void navigator.clipboard?.writeText(text).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); }, () => window.prompt("Copy this:", text));
    }}>
      {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}{copied ? "Copied" : label}
    </Button>
  );
}

/**
 * The listing's public link and a "Find us on Kadao" badge for the business's own website or
 * Facebook page. Each badge is a link back to Kadao, which helps both show up in search.
 */
export function ShareListingCard({ path, name, listed }: { path: string; name: string; listed: boolean }) {
  const origin = useOrigin();
  const url = origin ? `${origin}${path}` : "";
  // Tagged, so the admins' Listing leads page shows which shared link brought each guest.
  const tagged = (source: string, medium: string) => (url ? `${url}?utm_source=${source}&utm_medium=${medium}` : "");
  const badge = origin ? `${origin}/badge/find-us-on-kadao.svg` : "";
  const html = url ? `<a href="${tagged("business_site", "badge")}" target="_blank" rel="noopener"><img src="${badge}" alt="Find ${name.replace(/["<>&]/g, "")} on Kadao" width="180" height="48"></a>` : "";
  const post = url ? `Book with us on Kadao, the Bolinao travel app: ${tagged("facebook", "business_post")}` : "";
  return (
    <section className={`${dashboardCard} p-5 sm:p-6`} aria-labelledby="share-listing">
      <h2 id="share-listing" className="text-lg font-bold text-ink">Share your Kadao page</h2>
      {!listed ? (
        <p className="mt-2 text-sm text-muted">Your link appears here once your listing is shown to tourists.</p>
      ) : (
        <div className="mt-3 space-y-4 text-sm">
          <div>
            <p className="font-semibold text-ink">Your page</p>
            <p className="mt-1 break-all text-muted">{url || path}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <CopyButton text={tagged("business", "shared_link")} label="Copy link" />
              <CopyButton text={post} label="Copy Facebook post" />
              <a href={path} target="_blank" rel="noopener" className="inline-flex min-h-9 items-center gap-1.5 px-2 text-sm font-semibold text-primary hover:underline">
                Open <ExternalLink size={14} aria-hidden />
              </a>
            </div>
          </div>
          <div>
            <p className="font-semibold text-ink">Badge for your website</p>
            <p className="mt-1 text-muted">Paste this on your website so guests can book you on Kadao.</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- a fixed 180×48 SVG, the same file businesses embed */}
            <img src="/badge/find-us-on-kadao.svg" alt="Find us on Kadao" width={180} height={48} className="mt-2" />
            <div className="mt-2"><CopyButton text={html} label="Copy badge code" /></div>
          </div>
        </div>
      )}
    </section>
  );
}
