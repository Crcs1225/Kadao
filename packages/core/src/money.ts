/** All money is stored as integer centavos to avoid floating point errors. ₱1 = 100 centavos. */
export type Centavos = number;

export const pesos = (amount: number): Centavos => Math.round(amount * 100);

export const formatPeso = (value: Centavos): string =>
  `₱${(value / 100).toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/**
 * Pesos typed by a person to integer centavos, or null when it is not a valid amount
 * (empty, not a number, negative, or more than 2 decimals). Money is never a float past this edge.
 */
/** An optional price field: blank → null, a valid amount → centavos, anything else → undefined (invalid). */
export function parseOptionalPesos(text: string | undefined | null): Centavos | null | undefined {
  return (text ?? "").trim() === "" ? null : parsePesos(text) ?? undefined;
}

export function parsePesos(text: string | undefined | null, { allowZero = false }: { allowZero?: boolean } = {}): Centavos | null {
  const t = (text ?? "").trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const centavos = Math.round(Number(t) * 100);
  return centavos > 0 || (allowZero && centavos === 0) ? centavos : null;
}

/** Always two decimals (₱60.00), for amounts people pay or receive. */
export const formatPesoExact = (value: Centavos): string => `₱${(value / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
