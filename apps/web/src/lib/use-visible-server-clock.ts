"use client";

import { api } from "@kadao/backend/api";
import { useServerClock } from "@kadao/ui/use-server-clock";
import { useConvexConnectionState, useMutation } from "convex/react";
import { useCallback, useEffect, useState } from "react";

/**
 * Server time for offer countdowns (the server decides when an offer expires, never the browser
 * clock). Sampling pauses while the tab is hidden and restarts when it is shown or reconnects.
 * `offerIds` changes when the offers on screen change, so the clock is re-sampled for them.
 */
export function useVisibleServerClock(offerIds: string) {
  const { isWebSocketConnected, connectionCount } = useConvexConnectionState();
  const serverTime = useMutation(api.dispatch.serverTime);
  const sample = useCallback(() => serverTime({}), [serverTime]);
  const [visibility, setVisibility] = useState({ visible: true, activation: 0 });
  useEffect(() => {
    const update = () => setVisibility((previous) => {
      const visible = !document.hidden;
      return visible === previous.visible ? previous : { visible, activation: previous.activation + 1 };
    });
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return useServerClock(
    sample,
    Boolean(offerIds) && isWebSocketConnected && visibility.visible,
    connectionCount,
    `${visibility.activation}:${offerIds}`,
  );
}
