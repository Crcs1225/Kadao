"use client";

import { api } from "@kadao/backend/api";
import { useUser } from "@clerk/nextjs";
import { Suspense, useContext, useState } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";

import { ClerkSessionContext } from "@/features/auth/clerk-convex-provider";
import { touristReturnPath } from "@/lib/consoles";
import { useSearchParams } from "next/navigation";
import { leaveTo } from "@/lib/leave-to";
import { Card } from "@/components/ui/card";
import { btn } from "@/components/ui/console-ui";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { PageLoading } from "@/components/ui/loading";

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

  return (
    <main className="flex flex-1 items-center justify-center bg-cream p-6">
      <Card className="w-full max-w-md space-y-4 p-6">
        <h1 className="text-xl font-bold">{profile?.suspended ? "Account suspended" : "Account unavailable"}</h1>
        <p className="text-sm text-muted">Contact the Kadao admin for help accessing your account.</p>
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
          <button type="button" className={btn.primary} disabled={pending} onClick={() => void finish()}>Continue</button>
        ) : (
          <a className={btn.primary} href="/console">Try again</a>
        )}
        <SignOutButton className={btn.outline}>Sign out</SignOutButton>
      </Card>
    </main>
  );
}