import { manilaAt as at, manilaDate, manilaHour as hourOf } from "@kadao/core";

export { formatPeso as peso, formatPesoExact as pesoExact, manilaDate } from "@kadao/core";

/** The rules are in packages/core manila.ts; here "now" is this browser's clock. Queries take the day as an argument (they cannot read the clock). */
export const manilaToday = () => manilaDate(Date.now());
export const manilaHour = (now = Date.now()) => hourOf(now);
export const manilaAt = (daysFromToday: number, hour: number, now = Date.now()) => at(daysFromToday, hour, now);

const dateTime = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });
export const manilaDateTime = (ms: number) => dateTime.format(ms);

