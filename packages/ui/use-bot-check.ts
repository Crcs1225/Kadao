"use client";

import { useConvex, useQuery } from "convex/react";
import type { FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { useCallback, useRef, useState } from "react";

type Refs<P extends string> = {
  config: FunctionReference<"query", "public", Record<string, never>, { siteKey: string | null }>;
  verify: FunctionReference<"action", "public", { purpose: P; who: string; token: string }, null>;
};

/** How long a form waits for Cloudflare to finish looking at the visitor. */
const WAIT_MS = 20_000;

/**
 * The bot check in front of a public form or sign-in (backend convex/botCheck.ts). Put the website's or the phone's
 * `<BotCheck>` in the form and call `pass(who)` right before sending, with the same phone, email or username. Does
 * nothing while the check is off. Each pass is for one try: the widget then starts again.
 */
export function useBotCheck<P extends string>(refs: Refs<P>, purpose: P) {
  const { config, verify } = refs;
  const convex = useConvex();
  const siteKey = useQuery(config, {})?.siteKey ?? null;
  const [round, setRound] = useState(0);
  const token = useRef<string | null>(null);
  const waiting = useRef<((token: string) => void) | null>(null);

  /** From the widget: its answer, or null when that answer ran out. */
  const onToken = useCallback((next: string | null) => {
    token.current = next;
    if (next) waiting.current?.(next);
  }, []);

  const pass = useCallback(async (who: string) => {
    if (!(await convex.query(config, {})).siteKey) return;
    const answer = token.current ?? await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        waiting.current = null;
        reject(new ConvexError({ code: "bot_check_required" }));
      }, WAIT_MS);
      waiting.current = (value) => {
        clearTimeout(timer);
        waiting.current = null;
        resolve(value);
      };
    });
    token.current = null;
    try {
      await convex.action(verify, { purpose, who, token: answer });
    } finally {
      setRound((n) => n + 1);
    }
  }, [convex, config, verify, purpose]);

  return { pass, widget: { siteKey, purpose, round, onToken } };
}

export type BotCheckWidget = ReturnType<typeof useBotCheck>["widget"];
