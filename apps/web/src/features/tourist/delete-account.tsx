"use client";

import { api } from "@kadao/backend/api";
import { useConvex, useMutation, useQuery } from "convex/react";
import { Download, Trash2 } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { WithSignOut } from "@/features/auth/sign-out-button";
import { errorText, messageForCode } from "@/lib/errors";
import { pesoExact } from "@/lib/format";
import { leaveTo } from "@/lib/leave-to";

import { ErrorNote } from "./tourist-ui";
import { Input } from "@/components/ui/input";

/** Delete the account: erases personal details and unlinks the sign-in. Refused while something is under way. */
export function DeleteAccount() {
  return <WithSignOut>{(signOut) => <DeleteAccountCard signOut={signOut} />}</WithSignOut>;
}

function DeleteAccountCard({ signOut }: { signOut: () => Promise<unknown> }) {
  const check = useQuery(api.me.deletionCheck, {});
  const remove = useMutation(api.me.deleteAccount);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmId = useId();

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await remove({ confirm: "DELETE" });
      await signOut().catch(() => undefined);
      leaveTo("/");
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Card as="section" aria-labelledby="delete-account-title" className="space-y-3 border-danger/20 p-5">
      <h2 id="delete-account-title" className="flex items-center gap-2 font-bold text-ink"><Trash2 size={18} className="text-danger" aria-hidden /> Delete your account</h2>
      <p className="text-sm text-muted">
        Your name, mobile, photo, address, emergency contact, favourites and notifications are erased and you are signed out.
        Bookings, payments, safety reports and the words of your reviews stay without your name. <Link href="/delete-account" className="font-semibold text-primary underline">See what is deleted and kept</Link>
      </p>
      {check === undefined ? null : check.blocker ? (
        <p className="text-sm text-ink">
          {messageForCode(check.blocker)}
          {check.blocker === "account_has_credit" ? <> <Link href="/dashboard/cash-out" className="font-semibold text-primary underline">Cash out your credit</Link></> : null}
        </p>
      ) : open ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <label htmlFor={confirmId} className="grid gap-1 text-sm font-semibold text-ink">
            {check.credit > 0 ? <span className="text-danger">You lose your {pesoExact(check.credit)} of promo credit.</span> : null}
            Type DELETE to confirm. This cannot be undone.
            <Input id={confirmId} className="min-h-11 rounded-2xl px-4" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </label>
          {error ? <ErrorNote>{error}</ErrorNote> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || typed.trim() !== "DELETE"} variant="destructive">
              {busy ? "Deleting…" : "Delete my account"}
            </Button>
            <Button type="button" disabled={busy} variant="link" className="h-auto min-h-0 px-0 py-0 underline min-h-11 px-4 text-sm text-muted" onClick={() => { setOpen(false); setTyped(""); setError(null); }}>Keep my account</Button>
          </div>
        </form>
      ) : (
        <Button type="button" variant="outline" className="border-danger/40 font-bold text-danger hover:bg-danger-soft" onClick={() => setOpen(true)}>Delete account…</Button>
      )}
    </Card>
  );
}

/** "Download my data": the person's own details and records as a JSON file. */
export function DownloadMyData() {
  const convex = useConvex();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const data = await convex.query(api.me.exportData, {});
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `kadao-my-data-${data.exportedAt.slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="section" aria-labelledby="my-data-title" className="space-y-3 p-5">
      <h2 id="my-data-title" className="flex items-center gap-2 font-bold text-ink"><Download size={18} className="text-primary" aria-hidden /> Your data</h2>
      <p className="text-sm text-muted">Download your details, bookings, orders, credit and other records as a file (JSON).</p>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Button type="button" disabled={busy} onClick={() => void download()} variant="outline" className="font-bold">
        {busy ? "Preparing…" : "Download my data"}
      </Button>
    </Card>
  );
}
