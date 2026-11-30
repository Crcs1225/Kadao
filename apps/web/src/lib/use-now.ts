"use client";

import { useEffect, useState } from "react";

/** The current time, updated every `everyMs` (default 15 s). Lets the UI age live data without querying the clock on the server. */
export function useNow(everyMs = 15_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(timer);
  }, [everyMs]);
  return now;
}
