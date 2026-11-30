"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";

const shareAlike = "https://creativecommons.org/licenses/by-sa/3.0/";
const photoByStop: Record<string, { author: string; source: string; license?: string }> = {
  patar: { author: "Beltugade", source: "Patar_white_beach.jpg" },
  lighthouse: { author: "Beltugade", source: "Bolinao_beacon.JPG" },
  falls: { author: "Hommie09", source: "Bolinao_Falls.jpg" },
  "st-james": { author: "Ramon FVelasquez", source: "Facade_of_the_church_of_Bolinao,_Pangasinan.jpg", license: shareAlike },
  poblacion: { author: "Ramon FVelasquez", source: "Bolinao,Pangasinanjf6294_13.JPG", license: shareAlike },
};

export function TourStopPhotos({ stops, names, onLocate }: {
  stops: string[];
  names: string[];
  onLocate: (slug: string) => void;
}) {
  const scroller = useRef<HTMLUListElement>(null);
  const galleryId = useId();
  const headingId = useId();
  const [edges, setEdges] = useState({ start: true, end: true });
  const photos = stops.flatMap((slug, index) => Object.hasOwn(photoByStop, slug)
    ? [{ slug, index, name: names[index] ?? slug, ...photoByStop[slug] }] : []);

  useEffect(() => {
    const list = scroller.current;
    if (!list) return;
    const measure = () => {
      const start = list.scrollLeft <= 1;
      const end = list.scrollLeft + list.clientWidth >= list.scrollWidth - 1;
      setEdges((previous) => previous.start === start && previous.end === end ? previous : { start, end });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    list.addEventListener("scroll", measure, { passive: true });
    return () => { observer.disconnect(); list.removeEventListener("scroll", measure); };
  }, [stops]);

  function move(direction: -1 | 1) {
    const list = scroller.current;
    if (!list) return;
    const first = list.children[0] as HTMLElement | undefined;
    const second = list.children[1] as HTMLElement | undefined;
    const width = first && second ? second.offsetLeft - first.offsetLeft : list.clientWidth;
    list.scrollBy({ left: direction * width, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  if (!photos.length) return null;

  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-3 pt-2">
      <div className="flex items-center justify-between gap-3">
        <h3 id={headingId} className="text-lg font-extrabold text-ink">Stop photos</h3>
        {(!edges.start || !edges.end) && (
          <div className="flex gap-2">
            <button type="button" aria-label="Previous photo" aria-controls={galleryId} disabled={edges.start} onClick={() => move(-1)}
              className="grid size-11 place-items-center rounded-full border border-line bg-white text-ink disabled:opacity-40"><ChevronLeft size={18} aria-hidden /></button>
            <button type="button" aria-label="Next photo" aria-controls={galleryId} disabled={edges.end} onClick={() => move(1)}
              className="grid size-11 place-items-center rounded-full border border-line bg-white text-ink disabled:opacity-40"><ChevronRight size={18} aria-hidden /></button>
          </div>
        )}
      </div>
      <ul id={galleryId} ref={scroller} className="relative flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-0.5 pb-2 pt-0.5">
        {photos.map(({ slug, index, name }) => (
          <li key={`${slug}-${index}`} className="w-[76%] max-w-72 shrink-0 snap-start sm:w-[46%]">
            <button type="button" aria-label={`Show ${name} on the map`} onClick={() => onLocate(slug)}
              className="block w-full overflow-hidden rounded-2xl border border-line bg-white text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              <span className="relative block aspect-[4/3] bg-cream">
                <Image src={`/tour-stops/${slug}.webp`} alt="" fill sizes="(max-width: 640px) 76vw, 288px" className="object-cover" />
              </span>
              <span className="block break-words px-3 py-2 text-sm font-bold text-ink">{name}</span>
            </button>
          </li>
        ))}
      </ul>
      <details className="text-xs text-muted">
        <summary className="w-fit cursor-pointer">Photo credits</summary>
        <ul className="mt-2 space-y-1">
          {photos.map(({ slug, index, author, name, source, license }) => (
            <li key={`${slug}-${index}`}>
              <a href={`https://commons.wikimedia.org/wiki/File:${encodeURIComponent(source)}`} className="underline">{name} by {author}</a>
              {license && <> (<a href={license} className="underline">CC BY-SA 3.0</a>, resized and cropped for display)</>}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
