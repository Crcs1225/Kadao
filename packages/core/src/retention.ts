/**
 * How many days Kadao keeps things that are deleted on a schedule. The jobs in crons.ts read these, and the privacy
 * page (legal-pages.tsx) and docs/security/privacy.md say the same: change them together.
 */
export const RETENTION_DAYS = {
  /** Precise coordinates of an SOS; the event itself stays, for the count. */
  sosLocations: 30,
  chatMessages: 90,
  /** Photos of a refund claim, after the claim ended (decided 2026-12-06). */
  claimPhotos: 365,
  /** A problem report and its screenshots, after it was marked Fixed or Won't fix. */
  closedBugReports: 180,
  /** Papers and answers of an application that was not approved. */
  closedApplications: 30,
  /** Permits, clearances and Kadao Trusted papers, after they expired (a permit's date stays on record). */
  expiredPapers: 60,
  /** Requests for access that were closed. */
  closedAccessRequests: 90,
  spamAccessRequests: 30,
  listingInquiries: 180,
  listingLeads: 180,
  shareVisits: 180,
  savedRides: 90,
  /** A saved ride, after Kadao reminded the person. */
  remindedRides: 7,
  waitlist: 365,
  /** A "Notify me" address nobody confirmed. */
  unconfirmedWaitlist: 7,
  /** The Weekend Guide: the request, and the subscription of someone who confirmed email updates. */
  weekendGuide: 30,
  weekendGuideUpdates: 365,
  trafficDays: 800,
  sentEmails: 7,
} as const;

export type RetentionKey = keyof typeof RETENTION_DAYS;
