/**
 * Credits for the place photos in /public/tour-stops (Wikimedia Commons, or given by the place). The mobile app shows the
 * same files (lib/photos.ts), so keep the two lists in step when a photo changes.
 */
const shareAlike = { label: "CC BY-SA 3.0", url: "https://creativecommons.org/licenses/by-sa/3.0/" } as const;

export type PhotoCredit = { place: string; author: string; source: string; license: { label: string; url: string } | null; /** Used with the owner's permission: `source` is the page it came from. */ permission?: true };

export const SPOT_PHOTO_CREDITS: Record<string, PhotoCredit> = {
  patar: { place: "Patar Beach", author: "Beltugade", source: "Patar_white_beach.jpg", license: null },
  lighthouse: { place: "Cape Bolinao Lighthouse", author: "Beltugade", source: "Bolinao_beacon.JPG", license: null },
  falls: { place: "Bolinao Falls", author: "Hommie09", source: "Bolinao_Falls.jpg", license: null },
  "st-james": { place: "St. James the Great Parish", author: "Ramon FVelasquez", source: "Facade_of_the_church_of_Bolinao,_Pangasinan.jpg", license: shareAlike },
  poblacion: { place: "Bolinao town proper", author: "Ramon FVelasquez", source: "Bolinao,Pangasinanjf6294_13.JPG", license: shareAlike },
  // Permission confirmed by the Kadao owner on 2026-12-23.
  "enchanted-cave": { place: "Enchanted Cave", author: "Enchanted Cave Resort", source: "https://www.facebook.com/EnchantedCave/", license: null, permission: true },
};

export const creditUrl = ({ source, permission }: Pick<PhotoCredit, "source" | "permission">) => permission ? source : `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(source)}`;
