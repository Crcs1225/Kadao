import type { PartnerKind } from "@kadao/core";
import { BedDouble, Car, UserCheck, UtensilsCrossed, type LucideIcon } from "lucide-react";

export const KIND_LOOK: Record<PartnerKind, { icon: LucideIcon; tint: string }> = {
  driver: { icon: Car, tint: "bg-primary-soft text-primary" },
  guide: { icon: UserCheck, tint: "bg-accent/40 text-on-accent" },
  resort: { icon: BedDouble, tint: "bg-pink text-on-pink" },
  restaurant: { icon: UtensilsCrossed, tint: "bg-warning-soft text-warning" },
};
