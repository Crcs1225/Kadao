"use client";

import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";
import type { ReactNode } from "react";

const client = new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

/** Always signed out: public queries only. Components that read the session see a visitor. */
function useSignedOut() {
  return { isLoading: false, isAuthenticated: false, fetchAccessToken: async () => null };
}

/**
 * Convex for cached public pages (the landing page): no session is read on the server and no
 * Clerk script is loaded. A signed-in person who taps "Sign in" is sent to their home by the proxy.
 */
export function AnonymousConvexProvider({ children }: { children: ReactNode }) {
  return <ConvexProviderWithAuth client={client} useAuth={useSignedOut}>{children}</ConvexProviderWithAuth>;
}
