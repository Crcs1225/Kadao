"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { checkPartnerForm, PARTNER_FORMS, type PartnerKind } from "@kadao/core";
import { useAction as useConvexAction, useMutation } from "convex/react";
import { FileUp } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { button, ErrorNote } from "@/features/tourist/tourist-ui";
import { errorText } from "@/lib/errors";
import { manilaToday } from "@/lib/format";

import { PartnerFields, startValues } from "./partner-fields";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

const MAX_BYTES = 10 * 1024 * 1024;

/** One application: mobile number, the kind's questions, its papers and terms. */
export function ApplyForm({ kind, knownPhone, hasPhoto, initial, onSent }: { kind: PartnerKind; knownPhone: string | null; hasPhoto: boolean; initial: Record<string, string>; onSent: () => void }) {
  const form = PARTNER_FORMS[kind];
  const apply = useMutation(api.partners.apply);
  const setPhone = useMutation(api.me.setPhone);
  const upload = useConvexAction(api.media.upload);
  const [values, setValues] = useState(() => ({ ...startValues(kind), ...initial }));
  const [phone, setPhoneText] = useState(knownPhone ?? "");
  const [papers, setPapers] = useState<Record<string, File>>({});
  // A paper already sent is not sent again when something else has to be corrected.
  const sent = useRef(new Map<File, Id<"_storage">>());
  const [agreed, setAgreed] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = checkPartnerForm(kind, values, manilaToday());
  const needPhoto = form.needsPhoto === true && !hasPhoto;
  const complete = check.ok && form.files.every((f) => f.optional || papers[f.key]) && !needPhoto && phone.trim() !== "" && agreed;

  function choose(key: string, file: File | undefined) {
    if (!file) return;
    if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.type) || file.size > MAX_BYTES) return setError("Choose a JPG, PNG, WebP or PDF under 10 MB.");
    setError(null);
    setPapers((p) => ({ ...p, [key]: file }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    setError(null);
    if (!complete || busy) return;
    setBusy(true);
    try {
      if (phone.trim() !== knownPhone) await setPhone({ phone });
      const files = [];
      for (const f of form.files) {
        const file = papers[f.key];
        if (!file) continue;
        const fileId = sent.current.get(file) ?? await upload({ purpose: "partner_paper", mime: file.type, bytes: await file.arrayBuffer() });
        sent.current.set(file, fileId);
        files.push({ key: f.key, fileId });
      }
      await apply({ kind, values: check.values, files, acceptTerms: true });
      onSent();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="mt-6 space-y-5 border-t border-line pt-6" aria-label={`${form.title} application`}>
      <p className="rounded-2xl bg-primary-soft p-3 text-sm text-ink"><b>Have this ready:</b> {form.need}</p>
      {needPhoto ? <p className="rounded-2xl bg-warning-soft p-3 text-sm text-ink">Visitors recognise you by your photo. <Link href="/dashboard/account" className="font-semibold text-primary underline">Add your profile photo</Link> first, then come back.</p> : null}
      <label className="block text-sm font-semibold text-ink">Your mobile number (Kadao calls you on it)
        <Input className={`min-h-11 rounded-2xl px-4 mt-1`} type="tel" autoComplete="tel" maxLength={20} placeholder="0917 123 4567" value={phone} onChange={(e) => setPhoneText(e.target.value)} />
        {tried && !phone.trim() ? <span className="mt-1 block text-xs font-normal text-danger">Add your mobile number.</span> : null}
      </label>
      <PartnerFields kind={kind} values={values} problems={tried ? check.problems : {}} onChange={(k, v) => setValues((x) => ({ ...x, [k]: v }))} />
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-ink">Your papers</legend>
        <p className="text-xs text-muted">Photos or PDF. Only Kadao&apos;s admins see them. If you are not approved, they are deleted after 30 days.</p>
        {form.files.map((f) => (
          <div key={f.key}>
            <label className={`${button.outline} cursor-pointer focus-within:ring-2 focus-within:ring-primary`}>
              <FileUp size={16} aria-hidden /> {f.label}{f.optional ? " (optional)" : ""}: {papers[f.key] ? papers[f.key]!.name.slice(0, 30) : "choose file"}
              <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => { choose(f.key, e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {tried && !f.optional && !papers[f.key] ? <p className="mt-1 text-xs text-danger">Add this paper.</p> : null}
          </div>
        ))}
      </fieldset>
      <label className="flex items-start gap-3 rounded-2xl border border-line p-3 text-sm text-ink">
        <Checkbox className="mt-1" checked={agreed} onCheckedChange={(checked) => setAgreed(checked === true)} />
        <span>I agree: {form.terms}</span>
      </label>
      {error ? <ErrorNote>{error}</ErrorNote> : tried && !complete ? <ErrorNote>Some answers are missing. See the notes in red, and agree to the terms.</ErrorNote> : null}
      <Button type="submit" size="lg" disabled={busy}>{busy ? "Sending…" : "Send application"}</Button>
    </form>
  );
}
