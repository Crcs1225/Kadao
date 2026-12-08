/**
 * Spot photos for the demo, from the Superdesign drafts (Unsplash).
 * Before launch: check each photo's license, replace with own photos, and bundle them in
 * assets/spots for offline use (docs/design/implementation-plan.md).
 */
const U = (id: string, w = 800) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&q=80&w=${w}`;

const SPOT_PHOTOS: Record<string, string> = {
  patar: U('1544376798-89aa6b82c6cd'),
  lighthouse: U('1621274116901-70098495c024'),
  falls: U('1589136777351-fdc9c9c05c86'),
  'enchanted-cave': U('1507525428034-b723cf961d3e'),
  'st-james': U('1519046904884-53103b34b206'),
  poblacion: U('1524661135-423995f22d0b'),
};

export const spotPhoto = (key: string, width?: number) =>
  (SPOT_PHOTOS[key] ?? SPOT_PHOTOS.patar!).replace(/w=\d+/, `w=${width ?? 800}`);

/** Seeded demo stays use sample photos (they don't show the actual places; same as the web app). */
const STAY_DEMO_SPOT: Record<string, string> = { 'patar-cottages': 'patar', 'lighthouse-inn': 'lighthouse', 'falls-garden': 'falls', 'cove-homestay': 'poblacion' };

export const stayCover = (cover: string | null, demoMedia: string | null, width?: number) =>
  cover ?? (demoMedia && STAY_DEMO_SPOT[demoMedia] ? spotPhoto(STAY_DEMO_SPOT[demoMedia]!, width) : null);

/**
 * The backend gives some photos as web-app paths (e.g. the demo restaurants' "/restaurant-demo/…").
 * The phone has no such origin: load them from the Kadao web app.
 */
const WEB_ORIGIN = (process.env.EXPO_PUBLIC_WEB_URL || 'https://kadao.vercel.app').replace(/\/$/, '');
export const imageUri = (src: string | null | undefined) => (src ? (src.startsWith('/') ? `${WEB_ORIGIN}${src}` : src) : null);
