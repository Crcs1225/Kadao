import type { Centavos } from "./money";
import type { TenantConfig } from "./tenant";

export interface FareEntry {
  destinationId: string;
  destinationName: string;
  fare: Centavos;
}

/** Fare tables are versioned so the LGU-approved version in force on a trip date can be shown later. */
export interface FareTableVersion {
  version: number;
  tenantId: string;
  /** ISO date (YYYY-MM-DD) the version takes effect. */
  effectiveFrom: string;
  /** Reference to the LGU approval; unapproved drafts are never in force. */
  lguApprovalRef: string | null;
  entries: FareEntry[];
}

export function fareTableInForce(versions: FareTableVersion[], onDate: string): FareTableVersion | undefined {
  return versions
    .filter((v) => v.lguApprovalRef !== null && v.effectiveFrom <= onDate)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || b.version - a.version)[0];
}

export interface RideQuote {
  fareTableVersion: number;
  /** TODA fare, paid in cash to the driver. */
  fare: Centavos;
  /** Paid online (GCash / Maya). */
  bookingFee: Centavos;
  /** Paid online on advance bookings. */
  deposit: Centavos;
  total: Centavos;
  split: { driver: Centavos; platform: Centavos };
}

export function quoteRide(
  table: FareTableVersion,
  destinationId: string,
  config: TenantConfig,
  opts: { advance?: boolean } = {},
): RideQuote {
  const entry = table.entries.find((e) => e.destinationId === destinationId);
  if (!entry) throw new Error(`No fare for destination "${destinationId}" in table v${table.version}`);

  const { bookingFee, driverShareOfBookingFee, depositPercent } = config.fees;
  const total = entry.fare + bookingFee;
  const deposit = opts.advance ? Math.round((total * depositPercent) / 100) : 0;

  return {
    fareTableVersion: table.version,
    fare: entry.fare,
    bookingFee,
    deposit,
    total,
    split: {
      driver: entry.fare + driverShareOfBookingFee,
      platform: bookingFee - driverShareOfBookingFee,
    },
  };
}

/** Overtime after the tour cutoff, charged per started hour, plus an optional return fee for far spots. */
export function overtimeCharge(minutesPastCutoff: number, config: TenantConfig, returnFee: Centavos = 0): Centavos {
  if (minutesPastCutoff <= 0) return 0;
  return Math.ceil(minutesPastCutoff / 60) * config.tours.overtimePerHour + returnFee;
}
