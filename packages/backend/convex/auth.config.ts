import type { AuthConfig } from "convex/server";
import { convexAuthProvider } from "@convex-dev/auth/server";

declare const process: { env: { CLERK_JWT_ISSUER_DOMAIN?: string } };

// The existing provider remains active during the development migration. Clerk is
// accepted only when its issuer is explicitly configured for this deployment.
const clerkIssuer = process.env.CLERK_JWT_ISSUER_DOMAIN;
export default {
  providers: [convexAuthProvider(), ...(clerkIssuer ? [{ domain: clerkIssuer, applicationID: "convex" }] : [])],
} satisfies AuthConfig;
