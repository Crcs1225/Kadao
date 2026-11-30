"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";

import { Card } from "@/components/ui/card";
import { btn } from "@/components/ui/console-ui";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { PageLoading } from "@/components/ui/loading";

/** Active accounts are redirected before this page renders. */
export default function ConsoleHome() {
  const profile = useQuery(api.me.profile, {});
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
