/** Kinds on the Request access form (shared by the server page and the form). */
export const LEAD_KINDS = [
  { value: "driver", label: "Driver (tricycle)" },
  { value: "boat", label: "Boat operator" },
  { value: "guide", label: "Tour guide" },
  { value: "resort", label: "Resort or stay" },
  { value: "restaurant", label: "Restaurant" },
  { value: "rental", label: "Vehicle rental (self-drive)" },
  { value: "entertainment", label: "Band or entertainer / events" },
  { value: "other", label: "Other business" },
] as const;
export type LeadKind = (typeof LEAD_KINDS)[number]["value"];

export const isLeadKind = (value: unknown): value is LeadKind => LEAD_KINDS.some((k) => k.value === value);
