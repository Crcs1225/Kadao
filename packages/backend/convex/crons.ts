import { cronJobs } from "convex/server";

import { internal } from "./_generated/api";

const crons = cronJobs();

// Privacy: SOS coordinates are kept 30 days (docs/security/privacy.md).
crons.daily("purge old SOS locations", { hourUTC: 18, minuteUTC: 30 }, internal.safety.purgeOldSosLocations, {});

// Update certificate visibility and start sending expiry notices at midnight in Manila.
crons.daily("notify expired guide certificates", { hourUTC: 16, minuteUTC: 0 }, internal.guides.notifyExpiredCertificates, {});

// P1-13: resort permit reminders 30, 7 and 1 days before expiry, at 8:00 AM in Manila.
crons.daily("remind expiring resort permits", { hourUTC: 0, minuteUTC: 0 }, internal.resortPermits.remindExpiring, {});

crons.interval("purge stale live trips", { minutes: 15 }, internal.bookings.purgeOldLiveLocations, {});

// Idempotency keys only need to outlive a client's retries.
crons.hourly("purge old idempotency keys", { minuteUTC: 7 }, internal.maintenance.purgeIdempotencyKeys, {});

// Booking chat: messages, photos and voice notes are deleted after 90 days (decision 2026-12-09).
crons.daily("purge old chat messages", { hourUTC: 19, minuteUTC: 0 }, internal.chat.purgeExpired, {});

crons.hourly("purge unused media uploads", { minuteUTC: 13 }, internal.media.expireUploads, {});

export default crons;
