import { useSyncExternalStore } from "react";

/** Google AdSense account of Kadao. Public: it is also in public/ads.txt. */
export const ADSENSE_CLIENT = "ca-pub-1374087219429516";

const CONSENT = "kadao_ads_v1";
const CHANGE = "kadao-ads-change";
/** First-party cookies the AdSense script sets on our own domain. */
const AD_COOKIES = ["__gads", "__gpi", "__gpi_optout", "__eoi"];

/** Off until Google approves the site: before that there is no ad to show, so there is nothing to ask visitors. */
export const blogAdsOn = () => process.env.NEXT_PUBLIC_BLOG_ADS === "true";

export const isBlogPath = (pathname: string) => pathname === "/blog" || pathname.startsWith("/blog/");

function choice() {
  try {
    const value = window.localStorage.getItem(CONSENT);
    return value === "allow" || value === "decline" ? value : null;
  } catch {
    return null;
  }
}

function clearAdCookies() {
  const host = window.location.hostname;
  for (const name of AD_COOKIES) {
    for (const domain of ["", `; domain=${host}`, `; domain=.${host}`]) document.cookie = `${name}=; Max-Age=0; path=/${domain}`;
  }
}

export function setAdsChoice(value: "allow" | "decline") {
  try {
    window.localStorage.setItem(CONSENT, value);
  } catch {
    return;
  }
  if (value === "decline") clearAdCookies();
  window.dispatchEvent(new Event(CHANGE));
}

function subscribe(listener: () => void) {
  window.addEventListener(CHANGE, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHANGE, listener);
    window.removeEventListener("storage", listener);
  };
}

export function useAdsChoice() {
  return useSyncExternalStore(subscribe, choice, () => null);
}
