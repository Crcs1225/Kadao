/** All money is stored as integer centavos to avoid floating point errors. ₱1 = 100 centavos. */
export type Centavos = number;

export const pesos = (amount: number): Centavos => Math.round(amount * 100);

export const formatPeso = (value: Centavos): string =>
  `₱${(value / 100).toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
