"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { Card } from "@/components/ui/card";
import { btn } from "@/components/ui/console-ui";
import { errorText } from "@/lib/errors";
import { roleLabel } from "@/lib/role-labels";
import { leaveTo } from "@/lib/leave-to";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { Button } from "@/components/ui/button";

export default function InvitePage() {
  return <Suspense fallback={<p role="status" className="p-6">Loading invitation...</p>}><AcceptInvite /></Suspense>;
}

function AcceptInvite() {
  const code = useSearchParams().get("invite");
  const { isAuthenticated, isLoading } = useConvexAuth();
  const valid = code && /^[a-z0-9]{16,64}$/.test(code);
  const preview = useQuery(api.me.previewInvite, isAuthenticated && valid ? { inviteId: code } : "skip");
  const accept = useMutation(api.me.acceptInvite);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function confirm(inviteId: Id<"accountInvites">) {
    setPending(true);
    setError("");
    try {
      await accept({ inviteId });
      leaveTo("/console");
    } catch (error) {
      setError(errorText(error));
      setPending(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-cream p-4">
      <Card className="w-full max-w-md space-y-4 p-6">
        <h1 className="text-xl font-bold">Accept your Kadao invitation</h1>
        <p className="text-sm text-muted">Sign in with the email address that received the invitation.</p>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {!code || !valid ? <p role="alert">This invitation link is incomplete.</p>
          : isLoading ? <p role="status">Checking your account...</p>
            : isAuthenticated ? (
              <>
                {preview === undefined ? <p role="status">Checking the invitation...</p>
                  : preview ? (
                    <dl className="space-y-1 text-sm">
                      <div><dt className="inline font-semibold">Signed in as </dt><dd className="inline break-all">{preview.email}</dd></div>
                      <div><dt className="inline font-semibold">Kadao workspace </dt><dd className="inline">{preview.tenant}</dd></div>
                      <div><dt className="inline font-semibold">Role </dt><dd className="inline">{roleLabel[preview.role]}</dd></div>
                    </dl>
                  ) : <p role="alert" className="text-sm">This invitation is unavailable for this account. Use the invited email or ask your administrator to check the invitation.</p>}
                <div className="flex flex-wrap gap-2">
                  {preview && <Button type="button" disabled={pending}
                    onClick={() => void confirm(code as Id<"accountInvites">)}>{preview.accepted ? "Go to Kadao" : "Accept invitation"}</Button>}
                  <SignOutButton className={btn.outline} returnTo={`/accept-invite?invite=${code}`}>Use another account</SignOutButton>
                </div>
              </>
            ) : <Link className={btn.primary} href={`/sign-in/clerk/managed?invite=${code}`}>Sign in</Link>}
      </Card>
    </main>
  );
}
