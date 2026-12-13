"use client";

import { HandleSSOCallback, useSignIn } from "@clerk/nextjs";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AuthButton, AuthField } from "@/components/ui/auth-controls";
import { AuthError, useAuthAction, VerificationForm } from "./auth-flow-controls";
import { AuthHeading, AuthShell } from "./auth-shell";
import { leaveTo } from "@/lib/leave-to";

export function ClerkGoogleCallback({ query }: { query: string }) {
  return (
    <AuthShell layout="login">
      <AuthHeading title="Connecting your Google account">Please wait while Kadao finishes signing you in.</AuthHeading>
      <HandleSSOCallback
        navigateToApp={({ session, decorateUrl }) => leaveTo(decorateUrl(session?.currentTask ? `/sign-in/clerk/managed${query}` : `/console${query}`))}
        navigateToSignIn={() => leaveTo(`/sign-in/clerk/managed${query}`)}
        navigateToSignUp={() => leaveTo(`/sign-up/clerk/managed${query}`)}
      />
      <Link href={`/sign-in/clerk${query}`} className="text-sm font-bold text-blue-800 underline">Back to sign-in</Link>
    </AuthShell>
  );
}

export function ClerkLogin({ query }: { query: string }) {
  const { signIn, fetchStatus } = useSignIn();
  const action = useAuthAction();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [factor, setFactor] = useState<"email_code" | "totp" | null>(null);
  const pending = action.pending || fetchStatus === "fetching";
  const managed = `/sign-in/clerk/managed${query}`;

  async function advance() {
    if (signIn.status === "complete") {
      const { error } = await signIn.finalize({
        navigate: ({ session, decorateUrl }) => leaveTo(decorateUrl(session?.currentTask ? managed : `/console${query}`)),
      });
      if (error) throw error;
      return;
    }
    if (signIn.status === "needs_second_factor" || signIn.status === "needs_client_trust") {
      const factors = signIn.supportedSecondFactors;
      if (factors.some((candidate) => candidate.strategy === "email_code")) {
        setFactor("email_code");
        const { error } = await signIn.mfa.sendEmailCode();
        if (error) throw error;
        return;
      }
      if (factors.some((candidate) => candidate.strategy === "totp")) {
        setFactor("totp");
        return;
      }
    }
    leaveTo(managed);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      const { error } = await signIn.password({ identifier: email.trim(), password });
      if (error) throw error;
      setPassword("");
      await advance();
    }, "We couldn't sign you in. Check your credentials or use more sign-in options.");
  }

  return (
    <AuthShell layout="login">
      {factor ? <>
        <AuthHeading title="Verify your sign-in">{factor === "totp" ? "Enter the code from your authenticator app." : "Enter the code sent to your email address."}</AuthHeading>
        <VerificationForm pending={pending} error={action.error} back={() => {
          void action.run(async () => {
            const { error } = await signIn.reset();
            if (error) throw error;
            setFactor(null);
          }, "Couldn't restart sign-in. Try again.")
        }} resend={factor === "email_code" ? async () => {
          let sent = false;
          await action.run(async () => {
            const { error } = await signIn.mfa.sendEmailCode();
            if (error) throw error;
            sent = true;
          }, "Couldn't resend your code. Try again shortly.");
          return sent;
        } : undefined} verify={(code) => void action.run(async () => {
          const { error } = factor === "totp" ? await signIn.mfa.verifyTOTP({ code }) : await signIn.mfa.verifyEmailCode({ code });
          if (error) throw error;
          if (signIn.status !== "complete") return leaveTo(managed);
          await advance();
        }, "That code didn't work. Check it and try again.")} />
      </> : <>
        <AuthHeading title="Welcome back">Sign in to your Kadao account to continue.</AuthHeading>
        <form onSubmit={submit} className="space-y-4">
          <AuthField label="Email address" type="email" autoComplete="username" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          <AuthField label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <div className="text-right text-sm"><Link href={`/sign-in/clerk/recover${query}`} className="font-bold text-blue-800 underline">Forgot password?</Link></div>
          <AuthError>{action.error}</AuthError>
          <AuthButton type="submit" className="w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</AuthButton>
        </form>
        <button type="button" disabled={pending} className="min-h-12 w-full rounded-input border border-line bg-white px-4 text-sm font-bold text-ink hover:bg-cream disabled:opacity-50" onClick={() => void action.run(async () => {
          const { error } = await signIn.sso({
            strategy: "oauth_google",
            redirectUrl: `/console${query}`,
            redirectCallbackUrl: `/sign-in/clerk/google-callback${query}`,
          });
          if (error) throw error;
          if (signIn.status === "needs_second_factor" || signIn.status === "needs_client_trust") await advance();
        }, "Google sign-in couldn't start. Try again or sign in with email.")}>Continue with Google</button>
        <p className="text-center text-sm text-muted">New to Kadao? <Link href={`/sign-up/clerk${query}`} className="font-bold text-blue-800 underline">Create an account</Link></p>
        <p className="text-center text-sm text-muted">Driver, boat operator or business? <Link href="/partners#request" className="font-bold text-blue-800 underline">Request access</Link></p>
      </>}
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 border-t border-line pt-4 text-xs font-semibold text-muted">
        <a href={managed} className="underline">More sign-in options</a>
        <Link href={`/sign-in${query ? `${query}&staff=1` : "?staff=1"}`} className="underline">Staff or existing Kadao account</Link>
      </div>
    </AuthShell>
  );
}
