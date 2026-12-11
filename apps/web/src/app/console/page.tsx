"use client";

import { api } from "@kadao/backend/api";
import { useUser } from "@clerk/nextjs";
import { Suspense, useContext, useEffect, useState } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";

import { ClerkSessionContext } from "@/features/auth/clerk-convex-provider";
import { homeForRole, touristReturnPath } from "@/lib/consoles";
import { useSearchParams } from "next/navigation";
import { leaveTo } from "@/lib/leave-to";
import { Card } from "@/components/ui/card";
import { btn } from "@/components/ui/console-ui";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { PageLoading } from "@/components/ui/loading";
import { Button } from "@/components/ui/button";

/** Active accounts are redirected before this page renders. */
export default function ConsoleHome() {
  return <Suspense fallback={<PageLoading label="Loading account?" />}><ConsoleAccount /></Suspense>;
}

function ConsoleAccount() {
  const params = useSearchParams();
  const authError = params.has("authError");
  const returnTo = touristReturnPath(params.get("returnTo"));
  const clerk = useContext(ClerkSessionContext);
  const { isAuthenticated, isLoading } = useConvexAuth();
  const profile = useQuery(api.me.profile, clerk && (authError || !isAuthenticated) ? "skip" : {});
  if (clerk && (authError || (!isLoading && !isAuthenticated))) return <ClerkSetup ready={false} />;
  if (clerk && profile === null) return <ClerkSetup ready returnTo={returnTo} />;
  if (profile === undefined) return <PageLoading label="Loading account…" />;
  // An active account belongs on its home. The proxy usually sends it there before this page renders;
  // right after "Set up your Kadao account" the new profile arrives here a moment before the reload does.
  if (profile && !profile.suspended) return <OpenAccount to={profile.activeRole === "tourist" && returnTo ? returnTo : homeForRole(profile.activeRole)} />;
  // No profile without a Clerk session: often a sign-in still settling, so wait before calling it an error.
  if (profile === null) return <SettlingAccount />;

  return (
    <main className="flex flex-1 items-center justify-center bg-cream p-6">
      <Card className="w-full max-w-md space-y-4 p-6">
        <h1 className="text-xl font-bold">Account suspended</h1>
        <p className="text-sm text-muted">Contact the Kadao admin for help accessing your account.</p>
        <SignOutButton className={btn.outline}>Sign out</SignOutButton>
      </Card>
    </main>
  );
}

function OpenAccount({ to }: { to: string }) {
  useEffect(() => leaveTo(to), [to]);
  return <PageLoading label="Opening your account…" />;
}

/** Shows "Account unavailable" only if no account appears within a few seconds. */
function SettlingAccount() {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), 4000);
    return () => window.clearTimeout(timer);
  }, []);
  if (!waited) return <PageLoading label="Loading account…" />;
  return (
    <main className="flex flex-1 items-center justify-center bg-cream p-6">
      <Card className="w-full max-w-md space-y-4 p-6">
        <h1 className="text-xl font-bold">Account unavailable</h1>
        <p className="text-sm text-muted">Try again in a moment. If this keeps happening, contact the Kadao admin.</p>
        <a className={btn.primary} href="/console">Try again</a>
        <SignOutButton className={btn.outline}>Sign out</SignOutButton>
      </Card>
    </main>
  );
}

function ClerkSetup({ ready, returnTo }: { ready: boolean; returnTo?: string | null }) {
  const ensureProfile = useMutation(api.me.ensureProfile);
  const { user } = useUser();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function finish() {
    setPending(true);
    setError(false);
    try {
      const name = user?.unsafeMetadata.kadaoDisplayName;
      await ensureProfile(typeof name === "string" ? { name } : {});
      // Stays "Setting up…": the page reloads into the account.
      leaveTo(returnTo ? `/console?returnTo=${encodeURIComponent(returnTo)}` : "/console");
    } catch {
      setError(true);
      setPending(false);
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center bg-cream p-6">
      <Card className="w-full max-w-md space-y-4 p-6">
        <h1 className="text-xl font-bold">{ready ? "Set up your Kadao account" : "Could not connect your account"}</h1>
        {error && <p role="alert" className="text-sm text-danger">Verify your email and try again. If you already have a Kadao account, contact support.</p>}
        {ready ? (
          <Button type="button" disabled={pending} onClick={() => void finish()}>{pending ? "Setting up…" : "Continue"}</Button>
        ) : (
          <a className={btn.primary} href="/console">Try again</a>
        )}
        <SignOutButton className={btn.outline}>Sign out</SignOutButton>
      </Card>
    </main>
  );
}