import Image from "next/image";

import { cn } from "@/lib/cn";

type DriverPortrait = { name: string; photoUrl: string | null; demoPortrait: boolean };

export function DriverPhoto({ driver, className }: { driver: DriverPortrait; className?: string }) {
  const src = driver.photoUrl ?? (driver.demoPortrait ? "/landing/driver.jpg" : null);
  const frame = cn("size-16 shrink-0 rounded-2xl", className);
  if (!src) {
    return <span aria-hidden="true" className={cn(frame, "grid place-items-center bg-primary-soft text-xl font-extrabold text-primary")}>{driver.name.slice(0, 1)}</span>;
  }

  // Storage URLs come from Convex and the demo portrait is bundled.
  return <Image src={src} alt="" width={80} height={80} unoptimized className={cn(frame, "object-cover")} />;
}
