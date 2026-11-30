/**
 * Pesos typed by a person to integer centavos, or null when it is not a valid amount
 * (empty, not a number, negative, or more than 2 decimals). Money is never a float past this edge.
 */
export function parsePesos(text: string | undefined | null, { allowZero = false }: { allowZero?: boolean } = {}): number | null {
  const t = (text ?? "").trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const centavos = Math.round(Number(t) * 100);
  return centavos > 0 || (allowZero && centavos === 0) ? centavos : null;
}
