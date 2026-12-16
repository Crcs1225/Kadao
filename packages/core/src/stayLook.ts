/** How a stay without a photo is drawn (decided 2026-12-16): each kind has its own icon and colors. */
export type StayKind = "resort" | "hotel" | "inn" | "transient";

export const STAY_KIND_LABEL: Record<StayKind, string> = { resort: "Resort", hotel: "Hotel", inn: "Inn", transient: "Transient house" };

/** Color versions per kind, so neighbours in a list differ. */
export const STAY_LOOKS = 3;

/** "Inn" is not a stay type of its own: it is a hotel that calls itself an inn, a bed and breakfast, a lodge or a pension. */
const INN = /\b(inn|lodge|pension(ne)?|bed (&|and) breakfast|b ?& ?b)\b/i;

export function stayLook(stayType: "resort" | "hotel" | "transient", name: string): { kind: StayKind; version: number } {
  const kind = stayType === "hotel" && INN.test(name) ? "inn" : stayType;
  // From the name, so a place always looks the same, on the phone and on the website.
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + letter.codePointAt(0)!) % 9973;
  return { kind, version: sum % STAY_LOOKS };
}
