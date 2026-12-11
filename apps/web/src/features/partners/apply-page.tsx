"use client";

import { api } from "@kadao/backend/api";
import { PARTNER_FORMS, type PartnerKind } from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { useConfirm } from "@/components/ui/confirm-dialog";
import { Pill } from "@/components/ui/console-ui";
import { PageLoading } from "@/components/ui/loading";
import { card, ErrorNote, PageTitle } from "@/features/tourist/tourist-ui";
import { errorText } from "@/lib/errors";
import { manilaDateTime } from "@/lib/format";

import { ApplyForm } from "./apply-form";
import { KIND_LOOK } from "./partner-kinds";
import { Button } from "@/components/ui/button";

/** Work with Kadao: choose what to apply for, fill in its form and follow the answer. */
export function ApplyPage() {
  const mine = useQuery(api.partners.mine, {});
  const withdraw = useMutation(api.partners.withdraw);
  const confirm = useConfirm();
  const [open, setOpen] = useState<PartnerKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (mine === undefined) return <PageLoading label="Loading…" />;
  if (mine === null) return null;

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle title="Work with Kadao">Earn with visitors in Bolinao. Fill in one form; Kadao checks your papers and answers here and in Updates.</PageTitle>
      {error ? <div className="mb-4"><ErrorNote>{error}</ErrorNote></div> : null}
      <ul className="space-y-4">
        {mine.kinds.map(({ kind, partner, application }) => {
          const form = PARTNER_FORMS[kind];
          const { icon: Icon, tint } = KIND_LOOK[kind];
          const waiting = application?.status === "submitted";
          const declined = application?.status === "rejected";
          return (
            <li key={kind} className={card}>
              <div className="flex flex-wrap items-start gap-4">
                <span className={`grid size-14 shrink-0 place-items-center rounded-2xl ${tint}`}><Icon size={26} aria-hidden /></span>
                <div className="min-w-0 flex-1 basis-60">
                  <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold text-ink">{form.title}
                    {partner ? <Pill tone="success">Approved</Pill> : waiting ? <Pill tone="warning">Being checked</Pill> : declined ? <Pill tone="danger">Not approved</Pill> : null}
                  </h2>
                  <p className="mt-1 text-sm text-muted">{partner ? "Switch to it from your name at the top of the page." : waiting ? `Sent ${manilaDateTime(application.at)}. Kadao may call you.` : form.intro}</p>
                  {declined && !partner && application.note ? <p className="mt-2 rounded-2xl bg-danger-soft p-3 text-sm text-ink">{application.note}</p> : null}
                </div>
                {partner ? null : waiting ? (
                  <Button type="button" variant="outline" size="lg" onClick={async () => {
                    if (!(await confirm({ title: "Withdraw your application?", body: "Your papers are deleted. You can apply again later.", confirmLabel: "Withdraw", danger: true }))) return;
                    withdraw({ applicationId: application._id }).catch((e: unknown) => setError(errorText(e)));
                  }}>Withdraw</Button>
                ) : (
                  <Button type="button" variant={open === kind ? "outline" : "default"} size="lg" aria-expanded={open === kind} onClick={() => setOpen(open === kind ? null : kind)}>{open === kind ? "Close" : declined ? "Correct and resend" : "Apply"}</Button>
                )}
              </div>
              {open === kind && !partner && !waiting ? <ApplyForm kind={kind} knownPhone={mine.phone} hasPhoto={mine.hasPhoto} initial={declined ? application.values ?? {} : {}} onSent={() => setOpen(null)} /> : null}
            </li>
          );
        })}
      </ul>
      <p className="mt-6 text-center text-sm text-muted">More ways to work with Kadao are coming soon.</p>
    </div>
  );
}
