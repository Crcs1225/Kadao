"use client";

import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Star } from "lucide-react";
import { useState } from "react";

import { Alert, Section } from "@/components/ui/console-ui";
import { Loading } from "@/components/ui/loading";
import { useAction } from "@/features/admin/use-action";
import { manilaDate } from "@/lib/format";
import { LoadOlder } from "@/features/tourist/tourist-ui";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

type Review = FunctionReturnType<typeof api.resortReviews.mine>["page"][number];

/** Published guest reviews of the owner's place, each with a public reply the owner can write or remove. */
export function ResortReviews() {
  const { results, status, loadMore } = usePaginatedQuery(api.resortReviews.mine, {}, { initialNumItems: 10 });
  return (
    <Section variant="admin" title="Guest reviews">
      <p className="mb-4 text-sm text-muted">Reviews appear here once the Kadao admin publishes them. Your reply shows under the review on your public page.</p>
      {status === "LoadingFirstPage" ? <Loading label="Loading reviews…" /> : results.length === 0 ? <p className="text-sm text-muted">No published reviews yet.</p> : (
        <ul className="space-y-4">
          {results.map((r) => <ReviewRow key={r.id} review={r} />)}
        </ul>
      )}
      <LoadOlder status={status} onLoad={() => loadMore(10)} label="Show older reviews" />
    </Section>
  );
}

function ReviewRow({ review }: { review: Review }) {
  const reply = useMutation(api.resortReviews.reply);
  const { error, pending, run } = useAction();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(review.reply ?? "");
  return (
    <li className="rounded-card border border-line bg-white p-4">
      <p className="flex items-center gap-1 text-sm font-semibold text-ink" aria-label={`${review.rating} out of 5 stars`}>
        {Array.from({ length: 5 }, (_, i) => <Star key={i} size={14} className={i < review.rating ? "fill-warning text-warning" : "text-line"} aria-hidden />)}
        <span className="ml-2 text-xs font-normal text-muted">{manilaDate(review.createdAt)}</span>
      </p>
      <p className="mt-2 text-sm text-ink">{review.comment}</p>
      {review.photos.length ? (
        <div className="mt-2 flex gap-2">
          {/* Convex storage URLs (signed), so plain <img>. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {review.photos.map((url) => <img loading="lazy" decoding="async" key={url} src={url} alt="Guest photo" className="size-16 rounded-lg object-cover" />)}
        </div>
      ) : null}
      {error ? <div className="mt-3"><Alert>{error}</Alert></div> : null}
      {editing ? (
        <div className="mt-3 space-y-2">
          <label className="block text-sm font-semibold text-ink">Your public reply
            <Textarea className="mt-1 h-24 py-2" maxLength={600} value={text} autoFocus onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={pending || text.trim().length < 2} onClick={() => void run(async () => { await reply({ reviewId: review.id, reply: text }); setEditing(false); })}>{pending ? "Saving…" : "Post reply"}</Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => { setEditing(false); setText(review.reply ?? ""); }}>Cancel</Button>
          </div>
        </div>
      ) : review.reply ? (
        <div className="mt-3 rounded-input bg-cream p-3 text-sm">
          <p className="text-xs font-bold text-muted uppercase">Your reply</p>
          <p className="mt-1 text-ink">{review.reply}</p>
          <div className="mt-2 flex gap-2">
            <Button type="button" variant="outline" onClick={() => setEditing(true)}>Edit</Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => void run(async () => { await reply({ reviewId: review.id, reply: "" }); setText(""); })}>Remove</Button>
          </div>
        </div>
      ) : <Button type="button" variant="outline" className="mt-3" onClick={() => setEditing(true)}>Reply</Button>}
    </li>
  );
}
