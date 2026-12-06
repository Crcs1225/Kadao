"use client";

import { useConvexAuth } from "convex/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageLoading } from "@/components/ui/loading";
import { SignOutButton } from "./sign-out-button";

export function ConsoleSessionGate({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  if (isLoading) return <PageLoading fullScreen label="Checking your account…" />;
  if (isAuthenticated) return children;
  return (
    <main className="grid min-h-dvh flex-1 place-items-center bg-cream p-6">
      <div className="space-y-4 rounded-card bg-white p-6 shadow-soft">
        <h1 className="text-xl font-bold">Kadao couldn’t verify your session</h1>
        <Link className="mr-4 font-bold underline" href="/sign-in?staff=1">Sign in</Link>
        <SignOutButton className="font-bold underline">Clear session</SignOutButton>
      </div>
    </main>
  );
}
