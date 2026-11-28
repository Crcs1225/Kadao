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
  width ? SPOT_PHOTOS[key]?.replace(/w=\d+/, `w=${width}`) : SPOT_PHOTOS[key] ?? SPOT_PHOTOS.patar;
