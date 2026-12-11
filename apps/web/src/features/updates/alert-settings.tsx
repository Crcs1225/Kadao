"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { useState, useSyncExternalStore } from "react";

import { Card } from "@/components/ui/card";
import { Alert, btn, field } from "@/components/ui/console-ui";
import { useAction } from "@/features/admin/use-action";

const never = () => () => undefined;
const permissionNow = () => ("Notification" in window ? Notification.permission : "unsupported");

/** How the signed-in person hears about news with the page closed (email) or in another tab (browser alerts). */
export function AlertSettings({ browserAlerts }: { browserAlerts: boolean }) {
  const email = useQuery(api.email.mine, {});
  const first = useSyncExternalStore(never, permissionNow, () => "unsupported");
  const [asked, setAsked] = useState<string | null>(null);
  const permission = asked ?? first;
  if (!email) return null;
  return (
    <Card as="section" className="space-y-4 p-5">
      <h2 className="text-lg font-bold text-ink">How Kadao reaches you</h2>
      <EmailAddress email={email} />
      {browserAlerts && permission !== "unsupported" ? (
        <div className="border-t border-line pt-4 text-sm">
          {permission === "granted" ? <p>Browser alerts are on while a Kadao page is open.</p>
            : permission === "denied" ? <p className="text-muted">Browser alerts are blocked for Kadao. Allow them in your browser&apos;s site settings.</p>
              : <button type="button" className={btn.outline} onClick={() => void Notification.requestPermission().then(setAsked)}>Turn on browser alerts</button>}
        </div>
      ) : null}
    </Card>
  );
}

function EmailAddress({ email }: { email: { available: boolean; address: string | null; added: boolean; waitingFor: string | null } }) {
  const add = useMutation(api.email.add);
  const confirm = useMutation(api.email.confirm);
  const remove = useMutation(api.email.remove);
  const { error, pending, run } = useAction();
  const [wrong, setWrong] = useState(false);
  const [text, setText] = useState("");

  if (email.waitingFor) {
    return (
      <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        setWrong(false);
        void run(async () => { if (await confirm({ code: text })) setText(""); else setWrong(true); });
      }}>
        <label className="block text-sm font-semibold">Code sent to {email.waitingFor}
          <input className={`${field} mt-1 max-w-40`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={text} onChange={(event) => setText(event.target.value.replace(/\D/g, ""))} />
        </label>
        {wrong ? <Alert>That code is not right. Check the email and try again.</Alert> : error ? <Alert>{error}</Alert> : null}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={btn.primary} disabled={pending || text.length !== 6}>Confirm</button>
          <button type="button" className={btn.outline} disabled={pending} onClick={() => void run(async () => { await remove({}); setText(""); setWrong(false); })}>Use another address</button>
        </div>
      </form>
    );
  }
  if (email.address) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="min-w-0 break-words">Important news goes to <span className="font-bold">{email.address}</span>.</p>
        {email.added ? <button type="button" className={btn.outline} disabled={pending} onClick={() => void run(() => remove({}))}>Remove</button> : null}
        {error ? <Alert>{error}</Alert> : null}
      </div>
    );
  }
  if (!email.available) return <p className="text-sm text-muted">Email notices are not available right now. Keep this page open to hear about news.</p>;
  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void run(async () => { await add({ email: text }); setText(""); }); }}>
      <p className="rounded-2xl bg-warning-soft p-3 text-sm text-ink">Kadao cannot reach you when this website is closed. Add your email address.</p>
      <label className="block text-sm font-semibold">Email address
        <input className={`${field} mt-1 max-w-sm`} type="email" autoComplete="email" maxLength={254} required value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      {error ? <Alert>{error}</Alert> : null}
      <button type="submit" className={btn.primary} disabled={pending || !text.trim()}>{pending ? "Sending…" : "Send me a code"}</button>
    </form>
  );
}
