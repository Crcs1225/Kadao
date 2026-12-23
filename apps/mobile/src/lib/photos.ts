import { webUrl } from './web';

/**
 * Place photos: the same Wikimedia Commons files the web app serves from /tour-stops (credits on the
 * web About page, apps/web/src/features/site/photo-credits.ts). A place without a photo of its own has
 * none: another place's photo would show people the wrong place.
 */
const SPOT_PHOTO_KEYS = new Set(['patar', 'lighthouse', 'falls', 'st-james', 'poblacion']);

export const spotPhoto = (key: string) => SPOT_PHOTO_KEYS.has(key) ? webUrl(`/tour-stops/${key}.webp`) : null;

/** Seeded demo stays use sample photos (they don't show the actual places; same as the web app). */
const STAY_DEMO_SPOT: Record<string, string> = { 'patar-cottages': 'patar', 'lighthouse-inn': 'lighthouse', 'falls-garden': 'falls', 'cove-homestay': 'poblacion' };

export const stayCover = (cover: string | null, demoMedia: string | null) =>
  cover ?? (demoMedia && STAY_DEMO_SPOT[demoMedia] ? spotPhoto(STAY_DEMO_SPOT[demoMedia]!) : null);

/**
 * The backend gives some photos as web-app paths (e.g. the demo restaurants' "/restaurant-demo/…").
 * The phone has no such origin: load them from the Kadao web app.
 */
export const imageUri = (src: string | null | undefined) => (src ? (src.startsWith('/') ? webUrl(src) : src) : null);
