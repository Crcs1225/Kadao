"use client";

import { useMutation, usePaginatedQuery } from "convex/react";
import Image from "next/image";
import { useState } from "react";

import { api } from "@kadao/backend/api";

import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Alert, Section } from "@/components/ui/console-ui";
import { Loading } from "@/components/ui/loading";

import { useAction } from "./use-action";

export function SpotPhotoQueue() {
  const [filter, setFilter] = useState<"pending" | "approved">("pending");
  const { results: photos, status, loadMore } = usePaginatedQuery(api.catalog.spotPhotoQueue, { status: filter }, { initialNumItems: 24 });
  const moderate = useMutation(api.catalog.moderateSpotPhoto);
  const { pending, error, run } = useAction();
  const confirm = useConfirm();
  const removalLabel = filter === "pending" ? "Reject photo" : "Take photo down";

  return (
    <Section variant="admin" title="Visitor photo moderation">
      {error ? <Alert>{error}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant={filter === "pending" ? "default" : "outline"} aria-pressed={filter === "pending"} onClick={() => setFilter("pending")}>Pending review</Button>
        <Button type="button" variant={filter === "approved" ? "default" : "outline"} aria-pressed={filter === "approved"} onClick={() => setFilter("approved")}>Published</Button>
      </div>
      {status === "LoadingFirstPage" ? <Loading label="Loading visitor photos..." /> : !photos.length ? (
        <p className="text-sm text-muted">{filter === "pending" ? "No visitor photos awaiting review." : "No published visitor photos."}</p>
      ) : (
        <ul className="divide-y divide-line">
          {photos.map((photo) => (
            <li key={photo.id} className="space-y-3 py-4">
              <p className="font-bold">{photo.spot}</p>
              {photo.url ? (
                <a href={photo.url} target="_blank" rel="noreferrer" className="relative block size-32 overflow-hidden rounded-xl">
                  <Image src={photo.url} alt={filter === "pending" ? "Visitor photo pending moderation" : "Published visitor photo"} fill unoptimized className="object-cover" sizes="128px" />
                </a>
              ) : <p className="text-sm text-muted">Private preview unavailable. Look at “Private photos and papers” on System check.</p>}
              <div className="flex flex-wrap items-center gap-2">
                {filter === "pending" ? <Button type="button" disabled={pending || !photo.url}
                  onClick={() => void run(() => moderate({ id: photo.id, approve: true }))}>Publish photo</Button> : null}
                <Button type="button" variant="outline" disabled={pending}
                  onClick={async () => {
                    const confirmed = await confirm({
                      title: removalLabel,
                      body: "This permanently deletes the uploaded copy.",
                      confirmLabel: removalLabel,
                    });
                    if (confirmed) void run(() => moderate({ id: photo.id, approve: false }));
                  }}>{removalLabel}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {status === "CanLoadMore" || status === "LoadingMore" ? (
        <Button type="button" variant="outline" disabled={status === "LoadingMore"} onClick={() => loadMore(24)}>Show more photos</Button>
      ) : null}
    </Section>
  );
}
