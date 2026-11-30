/** Illustrative sample photos for the seeded demo stays. They don't show the actual properties. */
export type StayDemoMedia = { cover: string; icon: string | null; gallery: string[]; rooms: Map<string, string>; coverAlt: string };

const rooms = new Map([
  ["Standard room", "/stay-demo/standard.webp"],
  ["Family room", "/stay-demo/family.webp"],
]);

export const patarDemoMedia: StayDemoMedia = {
  cover: "/tour-stops/patar.webp",
  icon: "/stay-demo/patar-icon.webp",
  gallery: ["/stay-demo/patar-cottage.webp", "/stay-demo/patar-grounds.webp"],
  rooms,
  coverAlt: "Patar White Sand Beach, demo cover",
};

const DEMO_STAYS: Record<string, StayDemoMedia> = {
  "patar-cottages": patarDemoMedia,
  "lighthouse-inn": { cover: "/tour-stops/lighthouse.webp", icon: null, gallery: [], rooms, coverAlt: "Cape Bolinao lighthouse, demo cover" },
  "falls-garden": { cover: "/tour-stops/falls.webp", icon: null, gallery: [], rooms, coverAlt: "Bolinao Falls, demo cover" },
  "cove-homestay": { cover: "/stay-demo/family.webp", icon: null, gallery: [], rooms, coverAlt: "Sample family room, demo cover" },
};

export const stayDemoMedia = (key: string | null | undefined) => (key ? DEMO_STAYS[key] ?? null : null);
