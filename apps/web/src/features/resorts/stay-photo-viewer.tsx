"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import Image from "next/image";
import { useId, type RefObject } from "react";

import { Modal, type ModalHandle } from "@/components/ui/modal";

/** A photo full screen (shadcn/ui Dialog), opened by `dialog.current?.showModal()`. */
export function StayPhotoViewer({ dialog, title, photo, onClose, gallery }: {
  dialog: RefObject<ModalHandle | null>;
  title: string;
  photo?: string;
  onClose: () => void;
  gallery?: { index: number; count: number; onStep: (offset: number) => void };
}) {
  const titleId = useId();
  return (
    <Modal ref={dialog} title={title} labelledBy={titleId} onClose={onClose} closeOnOutside
      className="top-0 left-0 h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 rounded-none border-0 bg-ink/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-white sm:max-w-none sm:p-6">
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
    </Modal>
  );
}
