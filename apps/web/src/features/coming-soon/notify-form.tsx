"use client";

import { api } from "@kadao/backend/api";
import { useMutation } from "convex/react";
import { MailCheck } from "lucide-react";
import { useState, type FormEvent } from "react";

import { BotCheck, useBotCheck } from "@/components/bot-check";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { errorText } from "@/lib/errors";
import { TENANT } from "@/lib/tenant";

import { COMING_SOON, type ComingSoonService } from "./services";

/** "Notify me": an email and consent; Kadao sends a confirm link, then one email when the service opens. */
export function NotifyForm({ service }: { service: ComingSoonService }) {
  const join = useMutation(api.serviceWaitlist.join);
  const bot = useBotCheck("notify");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<null | { already: boolean }>(null);
  const { label } = COMING_SOON[service];

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const f = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      await bot.pass(String(f.get("email") ?? ""));
      const result = await join({
        tenantSlug: TENANT, service, email: String(f.get("email") ?? ""), consent: f.get("consent") === "on",
        website: String(f.get("website") ?? "") || undefined,
      });
      setSent(result);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <div role="status" className="flex gap-3 rounded-[2rem] bg-success-soft p-6 text-ink">
        <MailCheck size={24} className="shrink-0 text-success" aria-hidden />
        <div>
          <p className="font-bold">{sent.already ? "You're already on the list." : "Check your email."}</p>
          <p className="mt-1 text-sm">{sent.already
            ? `We'll email you once when ${label} opens.`
            : `Tap the link we sent to confirm. Then we'll email you once when ${label} opens.`}</p>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="grid gap-4 rounded-[2rem] border border-line bg-white p-6 shadow-soft">
      <label className="grid gap-1 text-sm font-semibold text-ink">
        Your email
        <Input name="email" type="email" autoComplete="email" maxLength={254} required placeholder="you@example.com" />
      </label>
      <label className="flex items-start gap-3 text-sm text-ink">
        <Checkbox name="consent" value="on" required className="mt-0.5" />
        <span>Email me once when {label} opens. Kadao deletes my address after that, or after 12 months.</span>
      </label>
      {/* Left empty by people; a bot that fills in every field is dropped. */}
      <label aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      <BotCheck {...bot.widget} />
      {error ? <p role="alert" className="rounded-2xl bg-danger-soft p-3 text-sm font-semibold text-danger">{error}</p> : null}
      <Button type="submit" size="lg" disabled={pending} className="justify-self-start">{pending ? "Sending…" : "Notify me"}</Button>
    </form>
  );
}
