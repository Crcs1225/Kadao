"use client";

import { api } from "@kadao/backend/api";
import { checkPartnerForm, PARTNER_FORMS, PARTNER_KINDS, type PartnerKind } from "@kadao/core";
import { useMutation } from "convex/react";
import { useState } from "react";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, field } from "@/components/ui/console-ui";
import { PartnerFields, startValues } from "@/features/partners/partner-fields";
import { manilaToday } from "@/lib/format";

import { AdminDialog } from "./admin-dialog";
import { useAction } from "./use-action";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

/** For someone who came in person: their account, role and details in one step. */
export function CreatePartnerForm() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>Create partner account</Button>
      {open ? <CreateDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

const EMPTY = { name: "", phone: "", username: "", password: "" };

function CreateDialog({ onClose }: { onClose: () => void }) {
  const create = useMutation(api.partners.createFor);
  const { error, pending, run } = useAction();
  const [kind, setKind] = useState<PartnerKind>("driver");
  const [account, setAccount] = useState(EMPTY);
  const [values, setValues] = useState(startValues("driver"));
  const [seen, setSeen] = useState(false);
  const [tried, setTried] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const check = checkPartnerForm(kind, values, manilaToday());
  const text = (key: keyof typeof EMPTY) => ({ className: field, value: account[key], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setAccount({ ...account, [key]: e.target.value }), required: true });

  function choose(next: PartnerKind) {
    setKind(next);
    setValues(startValues(next));
    setTried(false);
  }

  return (
    <AdminDialog title="Create partner account" pending={pending} onClose={onClose}>
      <form className="space-y-5" autoComplete="off" onSubmit={async (e) => {
        e.preventDefault();
        setTried(true);
        setCreated(null);
        if (!check.ok || !seen) return;
        if (await run(() => create({ kind, ...account, values: check.values }))) {
          setCreated(account.username.trim().toLowerCase());
          setAccount(EMPTY);
          setSeen(false);
          choose(kind);
        }
      }}>
        <p className="text-sm text-muted">Use this when the person is with you. They are approved at once. Give them the sign-in details privately and ask them to change the password.</p>
        <label className="block text-sm font-semibold">Kind of partner
          <Select value={kind} onValueChange={(v) => choose(v as PartnerKind)}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>{PARTNER_KINDS.map((k) => <SelectItem key={k} value={k}>{PARTNER_FORMS[k].title}</SelectItem>)}</SelectContent></Select>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">Full name<Input {...text("name")} maxLength={80} /></label>
          <label className="grid gap-1 text-sm font-semibold">Mobile number<Input {...text("phone")} type="tel" maxLength={20} placeholder="0917 123 4567" /></label>
          <label className="grid gap-1 text-sm font-semibold">Username<Input {...text("username")} pattern="[A-Za-z0-9_]{3,32}" /><span className="text-xs font-normal text-muted">3–32 letters, numbers or underscores.</span></label>
          <label className="grid gap-1 text-sm font-semibold">Starter password<Input {...text("password")} type="password" autoComplete="new-password" minLength={12} maxLength={72} /><span className="text-xs font-normal text-muted">12–72 characters.</span></label>
        </div>
        <PartnerFields kind={kind} values={values} problems={tried ? check.problems : {}} onChange={(k, v) => setValues((x) => ({ ...x, [k]: v }))} />
        <label className="flex items-start gap-2 text-sm">
          <Checkbox className="mt-1" checked={seen} onCheckedChange={(checked) => setSeen(checked === true)} />
          <span>I saw the original papers they gave ({PARTNER_FORMS[kind].files.map((f) => f.label).join(", ")}) and they match. The person agrees: {PARTNER_FORMS[kind].terms}</span>
        </label>
        {tried && !seen && !created ? <p className="text-xs text-danger">Confirm that you saw the papers.</p> : null}
        {error ? <Alert>{error}</Alert> : null}
        {created ? <p role="status" className="text-sm font-semibold text-success">Account @{created} is ready to sign in.</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>{created ? "Done" : "Cancel"}</Button>
          <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create account"}</Button>
        </div>
      </form>
    </AdminDialog>
  );
}
