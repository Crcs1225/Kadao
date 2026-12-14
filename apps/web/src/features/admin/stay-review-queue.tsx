"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import Image from "next/image";
import { useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, Section } from "@/components/ui/console-ui";

import { useAction } from "./use-action";
import { Loading } from "@/components/ui/loading";
import { Button } from "@/components/ui/button";

const reasons = { spam: "Spam", abuse: "Abusive content", privacy: "Private information", unrelated: "Unrelated" } as const;
type Reason = keyof typeof reasons;

export function StayReviewQueue() {
  const reviews = useQuery(api.resorts.reviewQueue, {});
  const moderate = useMutation(api.resorts.moderateReview);
  const [choices, setChoices] = useState<Record<string, Reason | "">>({});
  const { pending, error, run } = useAction();

  return (
    <Section variant="admin" title="Stay review moderation">
      <p className="mb-3 text-sm text-muted">Approve genuine positive and negative feedback. Decline only for the listed reasons. Approved reviews are published as written.</p>
      {error && <Alert>{error}</Alert>}
      {reviews === undefined ? <Loading label="Loading reviews…" /> : !reviews.length ? <p className="text-sm text-muted">No reviews awaiting moderation.</p> : (
        <ul className="divide-y divide-line">{reviews.map((review) => {
          const reason = choices[review.id];
          return (
            <li key={review.id} className="space-y-2 py-4">
              <p className="font-bold">{review.resort} · {review.rating} out of 5</p>
              {review.languageFlag && <p className="text-xs font-semibold text-warning">Language flag · human review required</p>}
              <p className="whitespace-pre-wrap break-words text-sm">{review.comment}</p>
              {!!review.photos.length && <div className="flex flex-wrap gap-2">{review.photos.map((url) => <a key={url} href={url} target="_blank" rel="noreferrer" className="relative size-20 overflow-hidden rounded-xl">
                <Image src={url} alt="Review attachment" fill unoptimized className="object-cover" sizes="80px" />
              </a>)}</div>}
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" disabled={pending}
                  onClick={() => void run(() => moderate({ id: review.id, approve: true }))}>Approve</Button>
                <label className="text-sm"><span className="sr-only">Reason to decline</span>
                  <Select value={reason ?? ""} onValueChange={(v) => setChoices({ ...choices, [review.id]: v as Reason | "" })}><SelectTrigger><SelectValue placeholder="Choose decline reason" /></SelectTrigger><SelectContent>
                    {Object.entries(reasons).map(([key, label]) => <SelectItem value={key} key={key}>{label}</SelectItem>)}
                  </SelectContent></Select>
                </label>
                <Button type="button" variant="outline" disabled={!reason || pending}
                  onClick={() => { if (reason) void run(() => moderate({ id: review.id, approve: false, reason })); }}>Decline</Button>
              </div>
            </li>
          );
        })}</ul>
      )}
    </Section>
  );
}
