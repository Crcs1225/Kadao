"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { AppIcon } from "@/components/ui/app-icon";

/** Things the app really does, shown while a page loads. Tap to see the next one. */
const TIPS = [
  "Tap the heart on a stay, restaurant or dish to keep it in Favorites.",
  "Follow your driver or your food rider on the Live map.",
  "All your rides, stays, tours and meals are in one place: My bookings.",
  "You can cancel a meal order while the kitchen is still preparing it.",
  "When your meal is ready, come any time that suits you.",
  "Your wallet, credits and cash-out are on one Wallet page.",
];

/** After this long without the page, the loading screen says so and offers a reload. */
const SLOW_MS = 10_000;
const noChanges = () => () => {};

/** Three hopping dots in the palette colours. */
function Dots({ size = "size-2" }: { size?: string }) {
  return (
    <span aria-hidden className="kadao-motion inline-flex items-end gap-1">
      {["bg-primary", "bg-accent", "bg-pink"].map((c, i) => (
        <span key={c} className={`${size} ${c} animate-kadao-hop rounded-full`} style={{ animationDelay: `${i * 0.15}s` }} />
      ))}
    </span>
  );
}

/** Small inline loader: hopping dots and what is loading. Use inside cards and lists. */
export function Loading({ label = "Loading…", className = "" }: { label?: string; className?: string }) {
  return (
    <p role="status" className={`flex items-center gap-2 text-sm text-muted ${className}`}>
      <Dots />
      <span>{label}</span>
    </p>
  );
}

/** Grey placeholder rows with a moving shine, for lists that are about to fill. */
export function SkeletonRows({ rows = 3, className = "" }: { rows?: number; className?: string }) {
  return (
    <div aria-hidden className={`kadao-motion space-y-3 ${className}`}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-soft">
          <span className="size-12 shrink-0 animate-kadao-shimmer rounded-xl bg-[linear-gradient(90deg,var(--color-line)_25%,var(--color-primary-soft)_50%,var(--color-line)_75%)] bg-size-[200%_100%]" />
          <span className="min-w-0 flex-1 space-y-2">
            <span className="block h-3 w-2/3 animate-kadao-shimmer rounded-full bg-[linear-gradient(90deg,var(--color-line)_25%,var(--color-primary-soft)_50%,var(--color-line)_75%)] bg-size-[200%_100%]" />
            <span className="block h-3 w-1/3 animate-kadao-shimmer rounded-full bg-[linear-gradient(90deg,var(--color-line)_25%,var(--color-primary-soft)_50%,var(--color-line)_75%)] bg-size-[200%_100%]" />
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * The branded loading screen: the Kadao icon bobbing, a progress bar, and a tip that changes
 * every few seconds (or when tapped). Tips are for tourists, so only their pages show them. When loading
 * takes long it says so and offers a reload. `fullScreen` fills the window; otherwise it fills the page area.
 */
export function PageLoading({ label = "Loading…", fullScreen = false }: { label?: string; fullScreen?: boolean }) {
  const [tip, setTip] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTip((t) => (t + 1) % TIPS.length), 4000);
    return () => window.clearInterval(timer);
  }, [tip]);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(timer);
  }, []);
  // Not usePathname: this is the fallback of prerendered pages, which may not read the URL.
  const tips = useSyncExternalStore(noChanges, () => window.location.pathname.startsWith("/dashboard"), () => false);

  return (
    <div role="status" aria-live="polite" className={`kadao-motion flex flex-col items-center justify-center px-4 text-center ${fullScreen ? "min-h-dvh flex-1 bg-cream" : "min-h-[60vh] py-10"}`}>
      <div className="relative">
        <span aria-hidden className="absolute inset-0 animate-ping rounded-[22%] bg-primary/20" />
        <span className="relative block animate-kadao-bob">
          <AppIcon size={72} className="shadow-cta" />
        </span>
      </div>
      <p className="mt-6 flex items-center gap-2 font-semibold text-ink">
        {label} <Dots size="size-1.5" />
      </p>
      <div aria-hidden className="mt-4 h-1.5 w-48 overflow-hidden rounded-full bg-primary-soft">
        <div className="h-full w-2/5 animate-kadao-slide rounded-full bg-linear-to-r from-primary via-accent to-pink" />
      </div>
      {slow ? (
        <div className="mt-6 text-sm text-muted">
          <p>This is taking longer than usual. Check your connection.</p>
          <button type="button" onClick={() => window.location.reload()} className="mt-3 inline-flex min-h-11 items-center rounded-full border border-line bg-white px-5 font-bold text-ink">Reload the page</button>
        </div>
      ) : null}
      {tips ? <button
        type="button"
        onClick={() => setTip((t) => (t + 1) % TIPS.length)}
        className="mt-8 w-full max-w-sm rounded-card bg-white p-4 text-left shadow-soft transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-primary"
      >
        <span className="block text-xs font-bold uppercase tracking-wider text-primary">Did you know?</span>
        <span key={tip} className="mt-1 block animate-kadao-fade text-sm text-ink">{TIPS[tip]}</span>
        <span className="mt-3 flex items-center justify-between text-xs text-muted">
          <span className="flex gap-1">
            {TIPS.map((_, i) => <span key={i} className={`h-1.5 rounded-full transition-all ${i === tip ? "w-4 bg-primary" : "w-1.5 bg-line"}`} />)}
          </span>
          <span>Tap for another tip</span>
        </span>
      </button> : null}
    </div>
  );
}
