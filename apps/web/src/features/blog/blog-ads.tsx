"use client";

import { useEffect } from "react";

import { blogAdsOn, isBlogPath, useAdsChoice } from "@/lib/ads";
import { ADSENSE_CLIENT } from "@/lib/adsense";

const SCRIPT_ID = "kadao-adsense";
const adsLoaded = () => document.getElementById(SCRIPT_ID) !== null;
/** Swapped in tests: jsdom cannot move to another page. */
export const browser = {
  open: (url: string) => window.location.assign(url),
  reload: () => window.location.reload(),
};

/**
 * Google ads, on the blog only and only for visitors who allowed them.
 *
 * A script cannot be unloaded, and Next changes pages without a reload. So once the ads script is in, every way out of
 * the blog is a full page load: ads never reach listings, sign-in, payments or the consoles.
 */
export function BlogAds() {
  const allowed = useAdsChoice() === "allow" && blogAdsOn();

  useEffect(() => {
    if (!allowed) {
      // Allowed earlier on this page and withdrawn now.
      if (adsLoaded()) browser.reload();
      return;
    }
    if (!adsLoaded()) {
      const script = document.createElement("script");
      script.id = SCRIPT_ID;
      script.async = true;
      script.crossOrigin = "anonymous";
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`;
      document.head.append(script);
    }
    const leave = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || (link.target && link.target !== "_self") || link.origin !== window.location.origin || isBlogPath(link.pathname)) return;
      event.preventDefault();
      event.stopPropagation();
      browser.open(link.href);
    };
    document.addEventListener("click", leave, true);
    return () => {
      document.removeEventListener("click", leave, true);
      // Left without a link (Back, or a button that changes the page).
      if (!isBlogPath(window.location.pathname)) browser.reload();
    };
  }, [allowed]);

  return null;
}
