import { webUrl } from './web';

/**
 * Place photos: the same Wikimedia Commons files the web app serves from /tour-stops (credits on the
 * web About page, apps/web/src/features/site/photo-credits.ts). Spots without a photo of their own
 * show Patar Beach.
 */
const SPOT_PHOTO_KEYS = new Set(['patar', 'lighthouse', 'falls', 'st-james', 'poblacion']);

/** `width` is kept for callers; the files are already sized for cards. */
export const spotPhoto = (key: string, _width?: number) => webUrl(`/tour-stops/${SPOT_PHOTO_KEYS.has(key) ? key : 'patar'}.webp`);

/** Detail covers use a place's photo only when the catalog has a matching asset. */
export const spotCover = (key: string) => SPOT_PHOTO_KEYS.has(key) ? spotPhoto(key) : null;

/** Seeded demo stays use sample photos (they don't show the actual places; same as the web app). */
const STAY_DEMO_SPOT: Record<string, string> = { 'patar-cottages': 'patar', 'lighthouse-inn': 'lighthouse', 'falls-garden': 'falls', 'cove-homestay': 'poblacion' };

export const stayCover = (cover: string | null, demoMedia: string | null, width?: number) =>
  cover ?? (demoMedia && STAY_DEMO_SPOT[demoMedia] ? spotPhoto(STAY_DEMO_SPOT[demoMedia]!, width) : null);

/**
 * The backend gives some photos as web-app paths (e.g. the demo restaurants' "/restaurant-demo/…").
 * The phone has no such origin: load them from the Kadao web app.
 */
export const imageUri = (src: string | null | undefined) => (src ? (src.startsWith('/') ? webUrl(src) : src) : null);
