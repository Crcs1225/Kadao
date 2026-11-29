/** Tenant-local (Asia/Manila) date, YYYY-MM-DD. Queries take it as an argument (they cannot read the clock). */
export const manilaToday = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

export const peso = (centavos: number) => `₱${(centavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
