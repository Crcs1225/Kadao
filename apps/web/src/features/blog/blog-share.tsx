"use client";

import { SHARE_APP_LABEL, shareApps, shareAppUrl } from "@kadao/core";
import { Check, Link2, Share2 } from "lucide-react";
import { useState } from "react";

import { ShareIcon, shareTarget, usePhoneShare } from "@/features/site/share-apps";

const look = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-line bg-white text-sm font-bold text-ink hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/** Share a blog post. Facebook and the others show the post's title, text and cover from the page itself. */
export function BlogShare({ url, title, image }: { url: string; title: string; image?: string | null }) {
  const { phone, sheet } = usePhoneShare();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("Copy this link", url);
    }
  }

  return (
    <div role="group" aria-label="Share this story" className="flex flex-wrap gap-2">
      {shareApps({ phone, image: Boolean(image) }).map((app) => {
        const href = shareAppUrl(app, { url, title, image });
        const label = `Share ${app === "email" ? "by" : "on"} ${SHARE_APP_LABEL[app]}`;
        return <a key={app} className={`${look} w-11`} href={href} {...shareTarget(href)} aria-label={label} title={label}><ShareIcon app={app} /></a>;
      })}
      {sheet ? (
        // Closing the share sheet rejects: nothing to do then.
        <button type="button" className={`${look} px-4`} onClick={() => void navigator.share({ title, url }).catch(() => undefined)}>
          <Share2 size={16} aria-hidden /> More apps
        </button>
      ) : null}
      <button type="button" className={`${look} px-4`} onClick={() => void copy()} aria-live="polite">
        {copied ? <Check size={16} aria-hidden /> : <Link2 size={16} aria-hidden />} {copied ? "Link copied" : "Copy link"}
      </button>
    </div>
  );
}
