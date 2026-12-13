"use client";

import { useSignUp } from "@clerk/nextjs";
import { checkPassword } from "@kadao/core";
import { BedDouble, Compass, MapPin, Truck } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AuthButton, AuthField } from "@/components/ui/auth-controls";
import { leaveTo } from "@/lib/leave-to";
import { AuthError, PasswordFields, useAuthAction, VerificationForm } from "./auth-flow-controls";
import { AuthHeading, AuthShell, AuthSteps } from "./auth-shell";
import { Checkbox } from "@/components/ui/checkbox";

const roles = [
  { id: "tourist", label: "Tourist", description: "Book rides, tours and stays", Icon: Compass },
  { id: "driver", label: "Driver", description: "Offer rides around Bolinao", Icon: Truck },
  { id: "resort", label: "Resort", description: "Manage your property and stays", Icon: BedDouble },
  { id: "guide", label: "Guide", description: "Offer local guided tours", Icon: MapPin },
] as const;

export function ClerkSignup({ query }: { query: string }) {
  const { signUp, fetchStatus } = useSignUp();
  const action = useAuthAction();
  const [step, setStep] = useState(0);
  const [role, setRole] = useState<(typeof roles)[number]["id"]>("tourist");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [legalAccepted, setLegalAccepted] = useState(false);
  const check = checkPassword(password, { name, username: email });
  const pending = action.pending || fetchStatus === "fetching";
  const managed = `/sign-up/clerk/managed${query}`;

  async function finish() {
    const { error } = await signUp.finalize({
      navigate: ({ session, decorateUrl }) => leaveTo(decorateUrl(session?.currentTask ? managed : `/console${query}`)),
    });
    if (error) throw error;
  }

  async function sendCode() {
    const { error } = await signUp.verifications.sendEmailCode();
    if (error) throw error;
  }

  function submitDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!legalAccepted || !name.trim() || !check.acceptable || password !== confirm) return;
    void action.run(async () => {
      const { error } = await signUp.password({ emailAddress: email.trim(), password, legalAccepted, unsafeMetadata: { kadaoDisplayName: name.trim() } });
      if (error) throw error;
      setPassword("");
      setConfirm("");
      if (signUp.status === "complete") return finish();
      if (signUp.unverifiedFields.includes("email_address")) {
        setStep(2);
        await sendCode();
        return;
      }
      leaveTo(managed);
    }, "We couldn't create your account. Check your email and password, or use more sign-up options.");
  }

  return (
    <AuthShell layout="signup">
      <AuthSteps current={step} steps={["Choose role", "Account details", "Verify email"]} />
      {step === 0 && <>
        <AuthHeading title="Join Kadao">Choose how you’ll use Kadao in Bolinao.</AuthHeading>
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="sr-only">Account type</legend>
          {roles.map(({ id, label, description, Icon }) => (
            <label key={id} className="relative flex min-w-0 cursor-pointer flex-col gap-2 rounded-card border border-line p-3 has-checked:border-primary has-checked:bg-primary-soft has-focus-visible:ring-2 has-focus-visible:ring-primary sm:p-5">
              <input type="radio" name="role" value={id} checked={role === id} onChange={() => setRole(id)} className="sr-only" />
              <Icon size={22} className="text-blue-800" aria-hidden="true" />
              <span className="text-sm font-bold sm:text-base">{label}</span>
              <span className="text-xs leading-relaxed text-muted">{description}</span>
            </label>
          ))}
        </fieldset>
        {role === "tourist" ? <AuthButton type="button" className="w-full" onClick={() => setStep(1)}>Continue</AuthButton> : (
          <p role="status" className="rounded-input bg-primary-soft p-4 text-sm text-ink">Partner accounts are set up with Kadao: <Link href="/partners#request" className="font-bold text-blue-800 underline">send a request for access</Link> and we call you back. If you already have an account, <Link href="/sign-in?staff=1" className="font-bold text-blue-800 underline">sign in as staff</Link>.</p>
        )}
      </>}
      {step === 1 && <>
        <button type="button" disabled={pending} onClick={() => { action.setError(""); setStep(0); }} className="text-sm font-semibold text-muted underline">Back to account type</button>
        <AuthHeading title="Create your account">Enter your details to get started.</AuthHeading>
        <form onSubmit={submitDetails} className="space-y-4">
          <AuthField label="Full name" autoComplete="name" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="Juan Dela Cruz" />
          <AuthField label="Email address" type="email" autoComplete="email" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          <PasswordFields password={password} confirm={confirm} setPassword={setPassword} setConfirm={setConfirm} check={check} />
          <label className="flex items-start gap-3 text-sm text-muted">
            <Checkbox className="mt-0.5 shrink-0" required checked={legalAccepted} onCheckedChange={(checked) => setLegalAccepted(checked === true)} />
            <span>I agree to the <Link href="/terms" className="font-semibold text-blue-800 underline">Terms</Link> and <Link href="/privacy" className="font-semibold text-blue-800 underline">Privacy policy</Link>.</span>
          </label>
          <AuthError>{action.error}</AuthError>
          <AuthButton type="submit" className="w-full" disabled={pending || !legalAccepted || !check.acceptable || password !== confirm}>{pending ? "Please wait…" : "Create account"}</AuthButton>
        </form>
      </>}
      {step === 2 && <>
        <AuthHeading title="Check your inbox">Enter the verification code for {email.trim()}.</AuthHeading>
        <VerificationForm pending={pending} error={action.error} back={() => void action.run(async () => {
          const { error } = await signUp.reset();
          if (error) throw error;
          setStep(1);
        }, "Couldn't restart sign-up. Try again.")}
          verify={(code) => void action.run(async () => {
            const { error } = await signUp.verifications.verifyEmailCode({ code });
            if (error) throw error;
            if (signUp.status === "complete") return finish();
            leaveTo(managed);
          }, "That code didn't work. Check it and try again.")}
          resend={async () => {
            let sent = false;
            await action.run(async () => { await sendCode(); sent = true; }, "Couldn't resend your code. Try again shortly.");
            return sent;
          }} />
      </>}
      <div id="clerk-captcha" />
      <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-center text-sm text-muted">
        <Link href={`/sign-in/clerk${query}`} className="font-bold text-blue-800 underline">Already have an account? Sign in</Link>
        <a href={managed} className="underline">More sign-up options</a>
      </p>
    </AuthShell>
  );
}
