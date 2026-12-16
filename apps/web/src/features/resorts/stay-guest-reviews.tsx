"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { usePaginatedQuery } from "convex/react";
import { Maximize2, Star } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";

import { card } from "@/features/tourist/tourist-ui";
import { Loading } from "@/components/ui/loading";
import { StayPhotoViewer } from "./stay-photo-viewer";
import { Button } from "@/components/ui/button";
import type { ModalHandle } from "@/components/ui/modal";

const PAGE_SIZE = 5;

const reviewDate = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });

export function StayGuestReviews({ resortId }: { resortId: Id<"resorts"> }) {
  const { results: reviews, status, loadMore } = usePaginatedQuery(api.resorts.approvedReviewPage, { resortId }, { initialNumItems: PAGE_SIZE });
  const dialog = useRef<ModalHandle>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [photo, setPhoto] = useState<{ url: string; caption: string } | null>(null);
  const [requestedPage, setRequestedPage] = useState(0);
  const lastLoadedPage = Math.max(0, Math.ceil(reviews.length / PAGE_SIZE) - 1);
  const page = Math.min(requestedPage, lastLoadedPage);
  const visibleReviews = reviews.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const hasMore = page < lastLoadedPage || status === "CanLoadMore" || status === "LoadingMore";

  // Nothing to show until a guest has written one.
  if (reviews.length === 0 && status !== "CanLoadMore") return null;
  return (
    <section className={`${card} min-w-0 p-4 sm:p-6`} aria-labelledby="guest-reviews">
      <h2 id="guest-reviews" className="text-xl font-extrabold text-ink">Verified guest reviews</h2>
      <p className="mt-1 text-sm text-muted">Guests who booked through Kadao can review once the property marks their stay completed.</p>
      {status === "LoadingFirstPage" ? <Loading label="Loading reviews…" className="mt-4" /> :
        (
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {visibleReviews.map((review) => (
              <li key={review.id} className="space-y-3 py-4 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <span role="img" aria-label={`${review.rating} out of 5 stars`} className="inline-flex gap-1">
                    {Array.from({ length: 5 }, (_, index) => (
                      <Star key={index} size={18} aria-hidden
                        className={index < review.rating ? "fill-star text-star" : "text-faint"} />
                    ))}
                  </span>
                  <time className="text-xs font-medium text-muted" dateTime={new Date(review.createdAt).toISOString()}>
                    {reviewDate.format(review.createdAt)}
                  </time>
                </div>
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{review.comment}</p>
                {review.reply ? (
                  <div className="rounded-xl bg-cream p-3 text-sm">
                    <p className="text-xs font-bold text-muted">Reply from the place</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-ink">{review.reply}</p>
                  </div>
                ) : null}
                {review.photos.length > 0 && (
                  <ul aria-label="Guest photos" className="flex flex-wrap gap-2">
                    {review.photos.map((url, index) => {
                      const caption = `Guest photo ${index + 1} of ${review.photos.length}`;
                      return (
                        <li key={`${url}-${index}`}>
                          <button type="button" aria-label={`View ${caption.toLowerCase()} full screen`} aria-haspopup="dialog"
                            onClick={(event) => {
                              opener.current = event.currentTarget;
                              setPhoto({ url, caption });
                              dialog.current?.showModal();
                            }}
                            className="group relative block size-16 overflow-hidden rounded-xl border border-line bg-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:size-20">
                            <Image src={url} alt="" fill unoptimized className="object-cover" sizes="(max-width: 640px) 64px, 80px" />
                            <span className="absolute bottom-1 right-1 grid size-6 place-items-center rounded-md bg-ink/75 text-white"><Maximize2 size={13} aria-hidden /></span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      {reviews.length > 0 && (hasMore || page > 0) && (
        <nav aria-label="Guest review pages" className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <Button type="button" variant="outline" disabled={page === 0} onClick={() => setRequestedPage(page - 1)}>Previous</Button>
          <span className="text-sm text-muted" role="status">Page {page + 1}</span>
          <Button type="button" variant="outline" disabled={!hasMore || status === "LoadingMore"} onClick={() => {
            setRequestedPage(page + 1);
            if (page === lastLoadedPage) loadMore(PAGE_SIZE);
          }}>{status === "LoadingMore" ? "Loading…" : "Next"}</Button>
        </nav>
      )}
      <StayPhotoViewer dialog={dialog} title={photo?.caption ?? "Guest photo"} photo={photo?.url}
        onClose={() => { setPhoto(null); opener.current?.focus(); }} />
    </section>
  );
}
