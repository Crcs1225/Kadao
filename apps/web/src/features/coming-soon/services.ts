import { Bike, Music } from "lucide-react";

/** Services that are coming soon (decided 2026-12-14): always "Coming soon" until they are built. */
export const COMING_SOON = {
  rentals: {
    label: "Rentals",
    path: "/rentals",
    icon: Bike,
    title: "Rent a ride.",
    accent: "Drive yourself.",
    line: "Rent a scooter, motorbike or car and drive yourself around Bolinao.",
    fil: "Malapit na: umupa ng scooter, motor o kotse at ikaw ang magmaneho sa Bolinao.",
    partnerKind: "rental",
    partnerCta: "List your vehicles",
    partnerLine: "Own scooters, motorbikes or cars for rent in Bolinao? Send a request and Kadao will call you.",
  },
  entertainment: {
    label: "Entertainment",
    path: "/entertainment",
    icon: Music,
    title: "Live music",
    accent: "and local events.",
    line: "Book local bands and find live music and events around Bolinao.",
    fil: "Malapit na: mag-book ng banda at maghanap ng live music at mga event sa Bolinao.",
    partnerKind: "entertainment",
    partnerCta: "List your band or act",
    partnerLine: "Play in a band, perform, or run events in Bolinao? Send a request and Kadao will call you.",
  },
} as const;

export type ComingSoonService = keyof typeof COMING_SOON;
