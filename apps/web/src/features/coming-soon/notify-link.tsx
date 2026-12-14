"use client";

import { api } from "@kadao/backend/api";
import { useMutation } from "convex/react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/errors";

import { COMING_SOON } from "./services";

/**
 * The confirm and remove links from the email. They act only on a button press, never on page load, so a mail
 * scanner that opens every link cannot confirm or remove an address by itself.
 */
export function NotifyLink({ action, token }: { action: "confirm" | "remove"; token: string }) {
  const confirm = useMutation(api.serviceWaitlist.confirm);
  const remove = useMutation(api.serviceWaitlist.remove);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<null | { service: keyof typeof COMING_SOON | null }>(null);

  async function onPress() {
    setPending(true);
    setError(null);
    try {
      setDone({ service: await (action === "confirm" ? confirm : remove)({ token }) });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  if (done) {
    const s = done.service ? COMING_SOON[done.service] : null;
    return (
      <div role="status" className="rounded-[2rem] bg-white p-6 shadow-soft">
        <p className="font-bold text-ink">{!s ? "This link no longer works." : action === "confirm" ? "You're on the list." : "Your email was removed."}</p>
        <p className="mt-1 text-sm text-muted">{!s
          ? "It was already used to remove the address, or the address was deleted after the launch email or 7 days without confirming."
          : action === "confirm" ? `We'll email you once when ${s.label} opens, then delete your address.` : "Kadao won't email you about it."}</p>
        <Link href={s?.path ?? "/"} className="mt-4 inline-block font-semibold text-primary hover:underline">{s ? `Back to ${s.label}` : "Go to Kadao"}</Link>
      </div>
    );
  }
  return (
    <div className="grid justify-items-start gap-3">
      <Button type="button" size="lg" disabled={pending || !token} onClick={() => void onPress()} variant={action === "remove" ? "outline" : "default"}>
        {pending ? "Please wait…" : action === "confirm" ? "Confirm my email" : "Remove my email"}
      </Button>
      {error ? <p role="alert" className="text-sm font-semibold text-danger">{error}</p> : null}
    </div>
  );
}
