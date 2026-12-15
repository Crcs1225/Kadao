"use client";

import { api } from "@kadao/backend/api";
import { useBotCheck as useSharedBotCheck, type BotCheckWidget } from "@kadao/ui/use-bot-check";
import type { FunctionArgs } from "convex/server";
import { useEffect, useRef } from "react";

type Turnstile = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string | null | undefined;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const turnstileNow = () => (window as unknown as { turnstile?: Turnstile }).turnstile;
let loading: Promise<Turnstile> | null = null;

/** Cloudflare's script, loaded once and only on a page that shows a guarded form. */
function loadTurnstile() {
  const ready = turnstileNow();
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    const fail = () => { loading = null; script.remove(); reject(new Error("Turnstile did not load")); };
    script.onload = () => { const turnstile = turnstileNow(); if (turnstile) resolve(turnstile); else fail(); };
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}

const REFS = { config: api.botCheck.config, verify: api.botCheck.verify };
export const useBotCheck = (purpose: FunctionArgs<typeof api.botCheck.verify>["purpose"]) => useSharedBotCheck(REFS, purpose);

/** Cloudflare Turnstile. Takes no space unless Cloudflare wants the visitor to tap a box. Nothing while the check is off. */
export function BotCheck({ siteKey, purpose, round, onToken, className }: BotCheckWidget & { className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);

  useEffect(() => {
    if (!siteKey) return;
    let gone = false;
    loadTurnstile().then((turnstile) => {
      if (gone || !box.current) return;
      widget.current = turnstile.render(box.current, {
        sitekey: siteKey, action: purpose, appearance: "interaction-only", size: "flexible", theme: "light",
        callback: (token: string) => onToken(token),
        "expired-callback": () => onToken(null),
        "error-callback": () => onToken(null),
      }) ?? null;
    }, () => undefined);
    return () => {
      gone = true;
      onToken(null);
      if (widget.current) turnstileNow()?.remove(widget.current);
      widget.current = null;
    };
  }, [siteKey, purpose, onToken]);

  // The last answer was used: ask for a new one.
  useEffect(() => {
    if (round > 0 && widget.current) turnstileNow()?.reset(widget.current);
  }, [round]);

  return siteKey ? <div ref={box} className={className} /> : null;
}
