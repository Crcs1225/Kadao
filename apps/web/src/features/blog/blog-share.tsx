"use client";

import { Check, Link2, Share2 } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { FacebookLogo, XLogo } from "@/components/ui/social-icons";

const pill = "inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-bold text-ink hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

const never = () => () => undefined;
/** Phones and tablets: their share sheet lists Messenger, Instagram, TikTok and the other installed apps. */
const hasShareSheet = () => typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;

/** Share a blog post. Facebook and X show the post's title, text and cover from the page itself. */
export function BlogShare({ url, title }: { url: string; title: string }) {
  const sheet = useSyncExternalStore(never, hasShareSheet, () => false);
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
      <a className={pill} target="_blank" rel="noopener noreferrer" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}>
        <FacebookLogo size={18} /> Facebook
      </a>
      <a className={pill} target="_blank" rel="noopener noreferrer" href={`https://x.com/intent/post?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`} aria-label="Share on X">
        <XLogo size={18} /> X
      </a>
      {sheet ? (
        // Closing the share sheet rejects: nothing to do then.
        <button type="button" className={pill} onClick={() => void navigator.share({ title, url }).catch(() => undefined)}>
          <Share2 size={16} aria-hidden /> More apps
        </button>
      ) : null}
      <button type="button" className={pill} onClick={() => void copy()} aria-live="polite">
        {copied ? <Check size={16} aria-hidden /> : <Link2 size={16} aria-hidden />} {copied ? "Link copied" : "Copy link"}
      </button>
    </div>
  );
}
