"use client";

import { useMutation, useQuery } from "convex/react";
import Image from "next/image";

import { api } from "@kadao/backend/api";

import { Button } from "@/components/ui/button";
import { Alert, Section } from "@/components/ui/console-ui";
import { Loading } from "@/components/ui/loading";

import { useAction } from "./use-action";

export function SpotPhotoQueue() {
  const photos = useQuery(api.catalog.spotPhotoQueue, {});
  const moderate = useMutation(api.catalog.moderateSpotPhoto);
  const { pending, error, run } = useAction();

  return (
    <Section variant="admin" title="Visitor photo moderation">
      {error ? <Alert>{error}</Alert> : null}
      {photos === undefined ? <Loading label="Loading visitor photos..." /> : !photos.length ? (
        <p className="text-sm text-muted">No visitor photos awaiting review.</p>
      ) : (
        <ul className="divide-y divide-line">
          {photos.map((photo) => (
            <li key={photo.id} className="space-y-3 py-4">
              <p className="font-bold">{photo.spot}</p>
              {photo.url ? (
                <a href={photo.url} target="_blank" rel="noreferrer" className="relative block size-32 overflow-hidden rounded-xl">
                  <Image src={photo.url} alt="Visitor photo pending moderation" fill unoptimized className="object-cover" sizes="128px" />
                </a>
              ) : <p className="text-sm text-muted">Private preview unavailable. Check private media in Platform Health.</p>}
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" disabled={pending || !photo.url}
                  onClick={() => void run(() => moderate({ id: photo.id, approve: true }))}>Publish photo</Button>
                <Button type="button" variant="outline" disabled={pending}
                  onClick={() => void run(() => moderate({ id: photo.id, approve: false }))}>Reject photo</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
