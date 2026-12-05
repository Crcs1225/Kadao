"use client";

import { useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { createContext, type ReactNode } from "react";

export const ClerkSessionContext = createContext(false);

export function ClerkConvexProvider({ children }: { children: ReactNode }) {
  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      <ClerkSessionContext.Provider value>{children}</ClerkSessionContext.Provider>
    </ConvexProviderWithClerk>
  );
}

const client = new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
