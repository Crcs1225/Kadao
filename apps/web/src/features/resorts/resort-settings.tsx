"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, btn, PageHeader, Section } from "@/components/ui/console-ui";
import { PageLoading } from "@/components/ui/loading";
import { AccountSettings } from "@/features/auth/account-settings";
import { DownloadMyData } from "@/features/auth/download-my-data";
import { stayDemoMedia } from "@/features/resorts/stay-demo-media";
import { stayTypes } from "@/features/resorts/stay-directory";
import { errorText } from "@/lib/errors";
import { manilaToday } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Tab = "business" | "payout" | "security";

export function ResortSettings() {
  const [tab, setTab] = useState<Tab>("business");
  const data = useQuery(api.resorts.dashboard, { onDate: manilaToday() });
  if (data === undefined) return <PageLoading label="Loading settings..." />;
  return <div className="mx-auto max-w-[88rem] space-y-6">
    <PageHeader title="Settings" summary="Manage your business profile, payout details and account security." />
    <Tabs value={tab} onValueChange={(next) => setTab(next as typeof tab)} className="gap-6">
      <TabsList aria-label="Resort settings" className="h-auto w-full flex-wrap justify-start gap-2 rounded-2xl border border-line bg-white p-2 sm:w-fit">
        {([ ["business", "Business profile"], ["payout", "Payout details"], ["security", "Security"] ] as const).map(([id, label]) => <TabsTrigger key={id} value={id} className="h-auto min-h-11 flex-none rounded-xl px-4 font-bold text-muted hover:bg-primary-soft hover:text-primary data-[state=active]:bg-primary data-[state=active]:text-white">{label}</TabsTrigger>)}
      </TabsList>
      <TabsContent value="business"><BusinessProfile resort={data.resort} /></TabsContent>
      <TabsContent value="payout"><PayoutDetails account={data.resort.payoutAccount} /></TabsContent>
      <TabsContent value="security" className="space-y-8"><AccountSettings section /><div className="max-w-md"><DownloadMyData /></div></TabsContent>
    </Tabs>
  </div>;
}

type Resort = NonNullable<ReturnType<typeof useQuery<typeof api.resorts.dashboard>>>["resort"];

function BusinessProfile({ resort }: { resort: Resort }) {
  const save = useMutation(api.resorts.saveListing);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true); setError(""); setMessage("");
    try { await save({ name: String(form.get("name") ?? ""), stayType: String(form.get("type")) as keyof typeof stayTypes, description: String(form.get("description") ?? "") }); setMessage("Business profile saved."); }
    catch (failure) { setError(errorText(failure)); } finally { setPending(false); }
  }
  const logo = resort.gallery?.find((photo) => photo.id === resort.profilePhotoId)?.url ?? stayDemoMedia(resort.demoMedia)?.icon;
  return <Section variant="admin" title="Business profile" action={<Link href="/resort/listing" className={btn.outline}>Manage listing and photos</Link>}>
    <div className="mb-6 flex flex-wrap items-center gap-4 rounded-2xl bg-slate-50 p-4">
      <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-primary-soft text-xl font-bold text-primary">{logo ? (
          // Convex storage link: next/image cannot optimize it.
          // eslint-disable-next-line @next/next/no-img-element
          <img loading="lazy" decoding="async" src={logo} alt={`${resort.name} logo`} className="size-full object-cover" />
        ) : resort.name.charAt(0).toUpperCase()}</span>
      <div><p className="font-bold text-ink">Business logo</p><p className="text-xs text-muted">Shown as the profile image on your public listing.</p><Link href="/resort/listing#property-photos" className="mt-2 inline-flex text-sm font-bold text-primary hover:underline">Upload or choose logo</Link></div>
    </div>
    <form onSubmit={(event) => void submit(event)} className="max-w-2xl space-y-4"><fieldset disabled={pending} className="space-y-4">
      <label className="block text-sm font-bold">Business name<Input name="name" className="mt-1" defaultValue={resort.name} maxLength={120} required /></label>
      <label className="block text-sm font-bold">Property type<Select name="type" defaultValue={resort.stayType}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(stayTypes).map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent></Select></label>
      <label className="block text-sm font-bold">Description<Textarea name="description" className="mt-1 min-h-28 py-2" defaultValue={resort.description} maxLength={2000} /></label>
    </fieldset>{error && <Alert>{error}</Alert>}{message && <p role="status" className="text-sm text-success">{message}</p>}<Button disabled={pending}>{pending ? "Saving..." : "Save business profile"}</Button></form>
  </Section>;
}

function PayoutDetails({ account }: { account: Resort["payoutAccount"] }) {
  const save = useMutation(api.resorts.setPayoutAccount);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true); setError(""); setMessage("");
    try { await save({ method: String(form.get("method")) as "gcash" | "maya" | "bank", accountName: String(form.get("accountName") ?? ""), accountNumber: String(form.get("accountNumber") ?? "") }); setMessage("Payout details saved."); }
    catch (failure) { setError(errorText(failure)); } finally { setPending(false); }
  }
  return <Section variant="admin" title="Payout details"><p className="mb-5 text-sm text-muted">Kadao sends what you earn to this account.</p>
    <form onSubmit={(event) => void submit(event)} className="max-w-xl space-y-4"><fieldset disabled={pending} className="space-y-4">
      <label className="block text-sm font-bold">Method<Select name="method" defaultValue={account?.method ?? "gcash"}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="gcash">GCash</SelectItem><SelectItem value="maya">Maya</SelectItem><SelectItem value="bank">Bank account</SelectItem></SelectContent></Select></label>
      <label className="block text-sm font-bold">Account name<Input name="accountName" className="mt-1" defaultValue={account?.accountName ?? ""} maxLength={100} autoComplete="name" required /></label>
      <label className="block text-sm font-bold">Account number<Input name="accountNumber" className="mt-1" defaultValue={account?.accountNumber ?? ""} maxLength={40} inputMode="numeric" autoComplete="off" required /></label>
    </fieldset>{error && <Alert>{error}</Alert>}{message && <p role="status" className="text-sm text-success">{message}</p>}<Button disabled={pending}>{pending ? "Saving..." : "Save payout details"}</Button></form>
  </Section>;
}
