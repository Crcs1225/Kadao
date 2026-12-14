"use client";

import { useSignIn } from "@clerk/nextjs";
import { checkPassword } from "@kadao/core";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { AuthButton, AuthField } from "@/components/ui/auth-controls";
import { leaveTo } from "@/lib/leave-to";
import { AuthError, PasswordFields, useAuthAction, VerificationForm } from "./auth-flow-controls";
import { AuthHeading, AuthShell, AuthSteps } from "./auth-shell";

export function ClerkRecovery({ query }: { query: string }) {
  const { signIn, fetchStatus } = useSignIn();
  const action = useAuthAction();
  const [step, setStep] = useState(0);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const check = checkPassword(password, { username: email });
  const pending = action.pending || fetchStatus === "fetching";
  const managed = `/sign-in/clerk/managed${query}`;

  async function requestCode() {
    const { error } = await signIn.create({ identifier: email.trim() });
    if (!error) await signIn.resetPasswordEmailCode.sendCode();
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      await requestCode();
      setStep(1);
    }, "Couldn't request a code. Try again shortly.");
  }

  function reset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!check.acceptable || password !== confirm || signIn.status !== "needs_new_password") return;
    void action.run(async () => {
      const { error } = await signIn.resetPasswordEmailCode.submitPassword({ password, signOutOfOtherSessions: true });
      if (error) throw error;
      setPassword("");
      setConfirm("");
      if (signIn.status !== "complete") return leaveTo(managed);
      const result = await signIn.finalize({
        navigate: ({ session, decorateUrl }) => leaveTo(decorateUrl(session?.currentTask ? managed : `/console${query}`)),
      });
      if (result.error) throw result.error;
    }, "Couldn't update your password. Try a different password or start over.");
  }

  function startOver() {
    void action.run(async () => {
      const { error } = await signIn.reset();
      if (error) throw error;
      setPassword("");
      setConfirm("");
      setStep(0);
    }, "Couldn't restart password recovery. Try again.");
  }

  return (
    <AuthShell layout="recovery">
      <AuthSteps current={step} steps={["Email address", "Verify code", "New password"]} />
      {step === 0 && <>
        <AuthHeading title="Reset your password">Enter the email address you use to sign in to Kadao.</AuthHeading>
        <form onSubmit={send} className="space-y-4">
          <AuthField label="Email address" type="email" autoComplete="email" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          <AuthError>{action.error}</AuthError>
          <AuthButton type="submit" className="w-full" disabled={pending}>{pending ? "Please wait…" : "Send verification code"}</AuthButton>
        </form>
      </>}
      {step === 1 && <>
        <AuthHeading title="Check your inbox">If a password reset is available for that address, you’ll receive a verification code.</AuthHeading>
        <VerificationForm pending={pending} error={action.error} back={startOver} resend={async () => {
          let sent = false;
          await action.run(async () => { await requestCode(); sent = true; }, "Couldn't request a code. Try again shortly.");
          return sent;
        }} verify={(code) => void action.run(async () => {
          const { error } = await signIn.resetPasswordEmailCode.verifyCode({ code });
          if (error || signIn.status !== "needs_new_password") throw error ?? new Error("Password reset incomplete");
          setStep(2);
        }, "That code didn't work. Check it or request another code.")} />
      </>}
      {step === 2 && <>
        <AuthHeading title="Create a new password">Choose a password you’ll use when you sign in again.</AuthHeading>
        <form onSubmit={reset} className="space-y-4">
          <PasswordFields password={password} confirm={confirm} setPassword={setPassword} setConfirm={setConfirm} check={check} />
          <AuthError>{action.error}</AuthError>
          <AuthButton type="submit" className="w-full" disabled={pending || !check.acceptable || confirm !== password}>{pending ? "Please wait…" : "Update password"}</AuthButton>
          <Button type="button" variant="link" className="h-auto min-h-0 px-0 py-0 underline text-sm text-muted" disabled={pending} onClick={startOver}>Start over</Button>
        </form>
      </>}
      <Link href={`/sign-in/clerk${query}`} className="block text-center text-sm font-bold text-blue-800 underline">Back to sign in</Link>
    </AuthShell>
  );
}
