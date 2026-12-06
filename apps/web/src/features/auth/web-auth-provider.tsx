import { ClerkProvider } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { Suspense, type ReactNode } from "react";

import { PageLoading } from "@/components/ui/loading";
import { ClerkConvexProvider } from "@/features/auth/clerk-convex-provider";
import { ConvexAuthNextjsServerProvider } from "@/lib/convex-auth";

/**
 * The signed-in session for every page that needs it (sign-in, consoles, dashboards, the public
 * directories with favorites and the cart). It reads the session on the server, so those pages
 * render per request; the landing page does not use it and is served from cache without Clerk's
 * scripts (see app/(home)/layout.tsx).
 */
export function AuthBoundary({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<PageLoading fullScreen />}>
      <WebAuthProvider>{children}</WebAuthProvider>
    </Suspense>
  );
}

async function WebAuthProvider({ children }: { children: ReactNode }) {
  const legacy = <ConvexAuthNextjsServerProvider>{children}</ConvexAuthNextjsServerProvider>;
  if (process.env.KADAO_WEB_CLERK !== "true") return legacy;
  const { userId } = await auth();
  return (
    <ClerkProvider signInUrl="/sign-in/clerk" signUpUrl="/sign-up/clerk">
      {userId ? <ClerkConvexProvider>{children}</ClerkConvexProvider> : legacy}
    </ClerkProvider>
  );
}
