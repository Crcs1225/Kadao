import { stayLook, type StayKind } from "@kadao/core";
import { stayGradients } from "@kadao/ui";
import { BedDouble, Hotel, House, TreePalm, type LucideIcon } from "lucide-react";

const ICON: Record<StayKind, LucideIcon> = { resort: TreePalm, hotel: Hotel, inn: BedDouble, transient: House };

/** Fills its box in place of a missing photo: the kind of stay's icon and colors over two waves (as in the phone app). */
export function StayPlaceholder({ stayType, name, iconSize = 56 }: { stayType: "resort" | "hotel" | "transient"; name: string; iconSize?: number }) {
  const { kind, version } = stayLook(stayType, name);
  const Icon = ICON[kind];
  const [from, to] = stayGradients[kind][version]!;
  return (
    <div aria-hidden className="relative grid size-full place-items-center text-white" style={{ background: `linear-gradient(135deg, ${from}, ${to})` }}>
      <svg className="absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none" fill="#FFFFFF">
        <path d="M0 74 C 20 64 35 84 55 74 S 85 66 100 76 V100 H0Z" fillOpacity="0.14" />
        <path d="M0 86 C 25 78 45 96 65 86 S 90 80 100 88 V100 H0Z" fillOpacity="0.16" />
      </svg>
      <Icon size={iconSize} strokeWidth={1.6} className="relative" />
    </div>
  );
}
