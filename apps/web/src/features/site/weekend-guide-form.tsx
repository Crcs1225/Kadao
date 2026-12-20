"use client";

import { api } from "@kadao/backend/api";
import { useMutation } from "convex/react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { BotCheck, useBotCheck } from "@/components/bot-check";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { errorText } from "@/lib/errors";
import { guideAttribution, guideClickKey } from "@/lib/lead-tracking";
import { TENANT } from "@/lib/tenant";

export function WeekendGuideForm() {
  const request = useMutation(api.weekendGuide.request);
  const bot = useBotCheck("notify");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    setPending(true);
    setError("");
    try {
      await bot.pass(email);
      await request({
        tenantSlug: TENANT, email, marketing: form.get("marketing") === "on",
        website: String(form.get("website") ?? "") || undefined,
        attribution: guideAttribution(),
      });
      setSent(true);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setPending(false);
    }
  }

  if (sent) return <p role="status" className="rounded-2xl bg-success-soft p-5 font-semibold">Check your inbox for your Bolinao Weekend Guide.</p>;
  return (
    <form onSubmit={(event) => void send(event)} className="grid gap-4 rounded-3xl border border-line bg-white p-6 shadow-soft">
      <label className="grid gap-2 text-sm font-semibold">
        Your email
        <Input name="email" type="email" autoComplete="email" maxLength={254} required placeholder="you@example.com" />
      </label>
      <label className="flex items-start gap-3 text-sm">
        <Checkbox name="marketing" value="on" className="mt-0.5" />
        <span>Send me occasional Kadao offers and travel updates. I can unsubscribe anytime.</span>
      </label>
      <label aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      <BotCheck {...bot.widget} />
      {error ? <p role="alert" className="text-sm font-semibold text-danger">{error}</p> : null}
      <Button type="submit" size="lg" disabled={pending}>{pending ? "Sending…" : "Email me the free guide"}</Button>
      <Link href="/privacy#collect" className="justify-self-start text-xs text-muted underline">Privacy policy</Link>
    </form>
  );
}

const GUIDE_LINKS = [
  { destination: "stays", label: "Browse stays", href: "/resorts" },
  { destination: "food", label: "Find places to eat", href: "/restaurants" },
  { destination: "rides", label: "Check a ride price", href: "/#fares" },
] as const;

export function WeekendGuideLinks() {
  const record = useMutation(api.weekendGuide.click);
  return (
    <div className="flex flex-wrap gap-3">
      {GUIDE_LINKS.map(({ destination, href, label }) => (
        <Link key={destination} href={href} className="rounded-input border border-line bg-white px-4 py-2 font-semibold text-primary hover:underline"
          onClick={() => {
            const retry = guideClickKey(destination);
            if (retry) void record({ tenantSlug: TENANT, destination }).catch(retry);
          }}>{label}</Link>
      ))}
    </div>
  );
}

export function WeekendGuideEmailSettings({ token }: { token: string }) {
  const manage = useMutation(api.weekendGuide.manage);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function choose(action: "confirm" | "remove") {
    setPending(true);
    try {
      const ok = await manage({ token, action });
      setMessage(ok
        ? action === "remove" ? "Your address was removed from the weekend guide list." : "Your Kadao email updates are confirmed."
        : "This link has expired or the option is no longer available.");
    } catch (cause) {
      setMessage(errorText(cause));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-3">
        <Button disabled={pending} onClick={() => void choose("confirm")}>Confirm email updates</Button>
        <Button disabled={pending} variant="outline" onClick={() => void choose("remove")}>Remove my address</Button>
      </div>
      {message ? <p role="status">{message}</p> : null}
    </div>
  );
}
