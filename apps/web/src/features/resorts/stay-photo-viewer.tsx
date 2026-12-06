"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import Image from "next/image";
import { useId, type RefObject } from "react";

export function StayPhotoViewer({ dialog, title, photo, onClose, gallery }: {
  dialog: RefObject<HTMLDialogElement | null>;
  title: string;
  photo?: string;
  onClose: () => void;
  gallery?: { index: number; count: number; onStep: (offset: number) => void };
}) {
  const titleId = useId();
  return (
    <dialog ref={dialog} aria-labelledby={titleId} onClose={onClose}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none border-0 bg-ink/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-white backdrop:bg-ink/90 sm:p-6">
      <div className="flex h-full min-h-0 flex-col gap-3">
        <header className="flex items-center justify-between gap-3">
          <h3 id={titleId} className="min-w-0 break-words font-bold">{title}</h3>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close photo"
            className="grid size-11 shrink-0 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25">
            <X size={22} aria-hidden />
          </button>
        </header>
        {photo && <div className="relative min-h-0 flex-1">
          <Image src={photo} alt={title} fill unoptimized className="object-contain" sizes="100vw" />
        </div>}
        {gallery && gallery.count > 1 && <footer className="flex items-center justify-center gap-4">
          <button type="button" aria-label="Previous photo" onClick={() => gallery.onStep(-1)}
            className="grid size-11 place-items-center rounded-full bg-white/15 hover:bg-white/25"><ChevronLeft aria-hidden /></button>
          <span role="status" className="text-sm tabular-nums">{gallery.index + 1} of {gallery.count}</span>
          <button type="button" aria-label="Next photo" onClick={() => gallery.onStep(1)}
            className="grid size-11 place-items-center rounded-full bg-white/15 hover:bg-white/25"><ChevronRight aria-hidden /></button>
        </footer>}
      </div>
    </dialog>
  );
}
