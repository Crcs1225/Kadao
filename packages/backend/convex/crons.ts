import { cronJobs } from "convex/server";

import { internal } from "./_generated/api";

const crons = cronJobs();

// Privacy: SOS coordinates are kept 30 days (docs/security/privacy.md).
crons.daily("purge old SOS locations", { hourUTC: 18, minuteUTC: 30 }, internal.safety.purgeOldSosLocations, {});

// Update certificate visibility and start sending expiry notices at midnight in Manila.
crons.daily("notify expired guide certificates", { hourUTC: 16, minuteUTC: 0 }, internal.guides.notifyExpiredCertificates, {});

// P1-13: resort permit reminders 30, 7 and 1 days before expiry, at 8:00 AM in Manila.
crons.daily("remind expiring resort permits", { hourUTC: 0, minuteUTC: 0 }, internal.resortPermits.remindExpiring, {});
// G-06: restaurant permits or barangay clearances, 30, 7 and 1 days before they expire, and when they lapse.
crons.daily("remind expiring restaurant permits", { hourUTC: 0, minuteUTC: 5 }, internal.restaurantPermits.remindExpiring, {});
crons.daily("remind expiring trusted papers", { hourUTC: 0, minuteUTC: 10 }, internal.trust.remindExpiring, {});
crons.daily("ask did you stay", { hourUTC: 2, minuteUTC: 0 }, internal.listingInquiries.askDidYouStay, {});

crons.interval("purge stale live trips", { minutes: 15 }, internal.bookings.purgeOldLiveLocations, {});

// Idempotency keys only need to outlive a client's retries.
crons.hourly("purge old idempotency keys", { minuteUTC: 7 }, internal.maintenance.purgeIdempotencyKeys, {});

crons.hourly("purge unused bot check passes", { minuteUTC: 23 }, internal.botCheck.purgeOld, {});

// Saved rides: tell people when rides can be booked (rideRequests.ts), and delete old ones.
crons.interval("remind saved rides", { minutes: 10 }, internal.rideRequests.remind, {});
crons.daily("purge old saved rides", { hourUTC: 20, minuteUTC: 10 }, internal.rideRequests.purgeOld, {});

crons.hourly("close unpaid bookings", { minuteUTC: 37 }, internal.maintenance.expireUnpaid, {});

crons.hourly("purge unused media uploads", { minuteUTC: 13 }, internal.media.expireUploads, {});

// Privacy: refund-claim photos are deleted a year after the claim ended (docs/security/privacy.md).
crons.daily("purge old claim photos", { hourUTC: 19, minuteUTC: 0 }, internal.restaurantClaims.purgeOldClaimPhotos, {});
// Booking chat messages are kept 90 days (privacy policy, decided 2026-12-09).
crons.daily("purge old chat messages", { hourUTC: 19, minuteUTC: 30 }, internal.chat.purgeOldMessages, {});
// Access requests that were closed are kept 90 days (privacy, decided 2026-12-13).
crons.daily("purge closed access requests", { hourUTC: 19, minuteUTC: 45 }, internal.partnerLeads.purgeClosed, {});
crons.daily("purge old notify-me addresses", { hourUTC: 19, minuteUTC: 47 }, internal.serviceWaitlist.purge, {});
crons.daily("purge expired weekend guide contacts", { hourUTC: 19, minuteUTC: 48 }, internal.weekendGuide.purge, {});
crons.hourly("send service launch emails", { minuteUTC: 41 }, internal.serviceWaitlist.sendLaunchBatch, {});
crons.daily("purge old listing leads", { hourUTC: 19, minuteUTC: 50 }, internal.listingLeads.purgeOld, {});
// Free-listing inquiries: the end-of-day summary for businesses past their daily emails (23:50 Manila, so the whole day goes in it), and 180-day retention.
crons.daily("send inquiry summaries", { hourUTC: 15, minuteUTC: 50 }, internal.listingInquiries.sendSummaries, {});
crons.daily("purge old listing inquiries", { hourUTC: 19, minuteUTC: 55 }, internal.listingInquiries.purgeOld, {});
crons.daily("purge old share visits", { hourUTC: 19, minuteUTC: 58 }, internal.shares.purgeOld, {});
// "Traffic we send" (G-07): bookings on Kadao of the day before (00:20 Manila), and old daily rows.
crons.daily("count bookings for traffic", { hourUTC: 16, minuteUTC: 20 }, internal.traffic.countBookings, {});
crons.daily("purge old traffic days", { hourUTC: 20, minuteUTC: 5 }, internal.traffic.purgeOld, {});
crons.monthly("monthly partner traffic reports", { day: 1, hourUTC: 1, minuteUTC: 30 }, internal.traffic.monthlyReports, {});

// 08:00 Manila: driver license and OR/CR reminders, and expired papers taken offline (R-07).
crons.daily("remind driver papers", { hourUTC: 0, minuteUTC: 10 }, internal.driverPapers.remind, {});

// R-04: tell the admins about stuck rides, waiting QR payments, unanswered SOS and old serious reports.
crons.interval("ops watch", { minutes: 10 }, internal.opsWatch.check, {});

// Privacy: papers of applications that were not approved are deleted after 30 days.
crons.daily("purge closed partner applications", { hourUTC: 20, minuteUTC: 0 }, internal.partners.purgeClosed, {});

// Privacy: problem reports from testers and their screenshots go 180 days after they were closed.
crons.daily("purge old bug reports", { hourUTC: 20, minuteUTC: 15 }, internal.bugReports.purgeOld, {});

// Privacy: emailed notices are not kept after a week.
crons.daily("purge sent emails", { hourUTC: 20, minuteUTC: 30 }, internal.email.purgeSent, {});

export default crons;
