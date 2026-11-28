import { setupConvexAuthServer } from "@convex-dev/auth/ssr";
import { api } from "@kadao/backend/api";

/** Server half of Convex Auth: the /auth/* route handlers. Only these functions may create a session. */
export const auth = setupConvexAuthServer({
  convexUrl: process.env.NEXT_PUBLIC_CONVEX_URL!,
  refreshSession: api.auth.refreshSession,
  signOut: api.auth.signOut,
  signIn: [api.auth.signInWithUsernamePassword, api.auth.signUpWithUsernamePassword],
  cookieOptions: { secure: process.env.NODE_ENV === "production" },
});
