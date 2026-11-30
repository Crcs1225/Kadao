import { parsePesos } from "@/lib/money-input";

/** Pesos typed by the admin to integer centavos (money is never a float past this edge). */
export const toCentavos = (pesos: string) => parsePesos(pesos, { allowZero: true }) ?? Math.round(Number(pesos) * 100);

/** A typed fare in pesos, or null if empty / not a number (never silently ₱0). */
export const fareCentavos = (pesos: string | undefined) => parsePesos(pesos, { allowZero: true });
