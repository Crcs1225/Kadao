/** Asia/Manila has no DST: UTC+8. Other tenants will pass their own offset when added. */
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Tenant-local calendar date "YYYY-MM-DD" for an instant. */
export function localDate(ms: number, offsetMs = MANILA_OFFSET_MS): string {
  return new Date(ms + offsetMs).toISOString().slice(0, 10);
}

export const DAY_MS = 24 * 60 * 60 * 1000;
