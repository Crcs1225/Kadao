"use client";

import Image from "next/image";
import { LazyMotion, domAnimation, m, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";

import { cn } from "@/lib/cn";

export type GalleryPhoto = { src: string; alt: string; caption: string };

/**
 * Fanned photo cards that spread out from one pile when the page loads (adapted from the 21st.dev "PhotoGallery").
 * Up to five photos. Offsets are in percent of a card, so the fan scales with the card size at every breakpoint.
 * Not draggable: on a phone, drag would capture the touch and stop the page from scrolling.
 */
const LAYOUT = [
  { x: "-148%", y: "8%", rotate: -5 },
  { x: "-74%", y: "18%", rotate: -2 },
  { x: "0%", y: "2%", rotate: 1.5 },
  { x: "74%", y: "14%", rotate: 3 },
  { x: "148%", y: "24%", rotate: -3 },
] as const;

export function PhotoGallery({ photos, delay = 0.3, className }: { photos: readonly GalleryPhoto[]; delay?: number; className?: string }) {
  const reduceMotion = useReducedMotion();
  const [spread, setSpread] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSpread(true), delay * 1000);
    return () => clearTimeout(timer);
  }, [delay]);

  const open = spread || reduceMotion === true;
  const middle = Math.floor(Math.min(photos.length, LAYOUT.length) / 2);

  return (
    <LazyMotion features={domAnimation} strict>
      <div className={cn("relative flex justify-center", className)}>
        {/* One card's footprint; the others fan out around it. */}
        <div className="relative size-20 min-[400px]:size-24 sm:size-36 xl:size-40">
          {photos.slice(0, LAYOUT.length).map((photo, index) => {
            const spot = LAYOUT[index]!;
            const fromMiddle = Math.abs(index - middle);
            return (
              <m.figure
                key={photo.src}
                className="absolute inset-0 m-0"
                style={{ zIndex: 50 - fromMiddle * 10 }}
                initial={false}
                animate={open ? { x: spot.x, y: spot.y, rotate: spot.rotate } : { x: 0, y: 0, rotate: 0 }}
                transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 70, damping: 12, delay: fromMiddle * 0.12 }}
                whileHover={reduceMotion ? undefined : { scale: 1.08, rotate: 0, zIndex: 60 }}
              >
                <div className="relative size-full overflow-hidden rounded-2xl border-4 border-white bg-white shadow-[0_18px_40px_-18px_rgb(30_20_60/0.45)] sm:rounded-3xl">
                  <Image
                    src={photo.src}
                    alt={photo.alt}
                    fill
                    sizes="(min-width: 1280px) 160px, (min-width: 640px) 144px, 96px"
                    preload={index === middle}
                    className="object-cover"
                    draggable={false}
                  />
                  <figcaption className="absolute inset-x-1.5 bottom-1.5 truncate rounded-full bg-white/90 px-2 py-0.5 text-center text-[9px] font-bold text-ink sm:inset-x-2 sm:bottom-2 sm:text-xs">
                    {photo.caption}
                  </figcaption>
                </div>
              </m.figure>
            );
          })}
        </div>
      </div>
    </LazyMotion>
  );
}
