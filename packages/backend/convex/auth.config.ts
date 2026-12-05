import type { AuthConfig } from "convex/server";
import { convexAuthProvider } from "@convex-dev/auth/server";

import { env } from "./_generated/server";

// The existing provider remains active during the development migration. Clerk is
// accepted only when its issuer is explicitly configured for this deployment.
const clerkIssuer = env.CLERK_JWT_ISSUER_DOMAIN;
export default {
  providers: [convexAuthProvider(), ...(clerkIssuer && clerkIssuer !== "disabled" ? [{ domain: clerkIssuer, applicationID: "convex" }] : [])],
} satisfies AuthConfig;
